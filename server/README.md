# Kriko relay

The relay is a small server that you run yourself. It serves one reader: you. It does two jobs.

1. Sync. Your devices keep the same profile, purchases and watches. The relay stores them as ciphertext. Your devices seal the data with a key that the relay never receives.
2. Watch while the computer is off. The relay reads each page that you choose every 6 hours. It pushes an alert to your phone through [ntfy](https://ntfy.sh) when a price crosses your target.

## What the relay can see

| Data | Readable by the relay | Note |
|---|---|---|
| Profile, purchases, watch settings | No | AES-256-GCM. Only your devices hold the key. |
| Your identity | No | The relay stores the hash of a token derived from your key. It stores no account, email or name. The first device that presents the setup word claims the relay. |
| A page that you turned on in the cloud | Yes, the address | A server that fetches a page must know the address. The relay keeps it encrypted at rest under `KRIKO_CLOUD_SECRET`. The API and the logs use its hash. |
| The product name | Only with private labels off | With private labels on, the relay learns "a page you watch" and never the name. |
| A push | A label and a price | The relay sends them to your ntfy topic. It never sends an address. |

The relay never receives a page that you did not turn on in the cloud. The local engine watches such a page while it runs.

## Install

Use a small Linux machine with Python 3.13 and a domain name that points to it.

1. Create a system user and install Kriko:

   ```bash
   sudo useradd --system --no-create-home kriko-relay
   sudo git clone https://github.com/Berbadov/kriko /opt/kriko
   cd /opt/kriko && sudo python3 -m venv venv && sudo venv/bin/pip install .
   ```

2. Write the secrets file. It holds `KRIKO_CLOUD_SECRET` and `KRIKO_CLOUD_SETUP`:

   ```bash
   printf 'KRIKO_CLOUD_SECRET=%s\nKRIKO_CLOUD_SETUP=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 16)" \
     | sudo tee /etc/kriko-relay.env >/dev/null && sudo chmod 600 /etc/kriko-relay.env
   ```

3. Install and start the service:

   ```bash
   sudo cp server/kriko-relay.service /etc/systemd/system/
   sudo systemctl enable --now kriko-relay
   ```

4. Put Caddy in front of the relay for HTTPS. Use `server/Caddyfile` as the template. Open ports 80 and 443. The relay listens only on `127.0.0.1:8080`.

## Connect

1. Read the setup word: `sudo cat /etc/kriko-relay.env`.
2. Connect soon after you start the relay. Until the first device claims it, the setup word alone protects the relay. A relay with no setup word refuses every claim.
3. Run the local engine (`python -m app.web`). Send `POST /api/cloud/connect` with `server_url` (an `https` address), `setup_code`, and optional `private_labels`.
4. Send `GET /api/cloud/pairing` to read the pairing code and the ntfy topic. Enter the code on the phone or on another computer.
5. To start again, send `DELETE /api/cloud`. This releases the relay.

The setup word is needed once.

Alerts: install the ntfy app and subscribe to the topic from step 4. By default alerts go through the public ntfy.sh. It can see the label and the price in a push.
To keep them private, run your own ntfy server. Set `KRIKO_CLOUD_NTFY` in `/etc/kriko-relay.env`.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `KRIKO_CLOUD_SECRET` | none | Seals watched addresses at rest. Always set it. |
| `KRIKO_CLOUD_SETUP` | none | The word that lets the first device claim the relay. |
| `KRIKO_CLOUD_DB` | `kriko-cloud.sqlite` | The database path. The service file sets `/var/lib/kriko-relay/relay.sqlite`. |
| `KRIKO_CLOUD_NTFY` | `https://ntfy.sh` | The ntfy server for alerts. |
| `KRIKO_CLOUD_SWEEP_MINUTES` | 30 | Minutes between sweeps. A sweep reads the pages that are due. |
| `KRIKO_CLOUD_MAX_WATCHES` | 100 | The most cloud watches. |
| `KRIKO_CLOUD_MAX_BLOB` | 262144 | The most bytes in one sealed blob. |

## Keep it safe

- Fetching an address that the relay was handed is the risky part. The relay refuses any address that does not resolve to a public address. It checks again at every redirect.
- The relay allows only the ordinary web ports (80 and 443), only text pages, and at most 2 MB.
- The service file adds a second wall: no route from the relay to private ranges or to the metadata address of a cloud host.
- Set `KRIKO_CLOUD_SECRET`. Without it, the relay makes a key next to the database. That key protects nothing from a person who copies the disk.
- Back up `/var/lib/kriko-relay`. Your devices hold all your data, and a reconnect sends it again. If you lose `KRIKO_CLOUD_SECRET`, you lose only the watched addresses. The local engine sends them again on its next sync.
- One relay serves one reader, so there is no account system. Whoever holds the key owns the relay. If you lose a phone, disconnect and connect again.

## Protocol, for a phone app

One 32-byte key gives three values with HKDF-SHA256 (info `kriko/<name>`):

| Value | Use |
|---|---|
| `token` | 32 bytes, base64url. The bearer token. |
| `topic` | `kriko-` plus 16 bytes in hex. The ntfy topic. |
| `enc` | The AES-256-GCM key. |

A blob is `b"K1" + nonce(12) + ciphertext`. The name of the blob is the associated data. See `src/app/cloud.py`. The routes are in `server/kriko_cloud/app.py`.

| Route | Purpose |
|---|---|
| `PUT /v1/owner` | Claim the relay (first time: header `X-Kriko-Setup`), or confirm it. Body: `{"topic": ...}`. |
| `GET /v1/blob/{name}`, `PUT /v1/blob/{name}` | Read or write a sealed blob. A write carries `X-Kriko-Expect: <version>`. The relay answers 409 if the blob moved. |
| `GET /v1/watches`, `PUT /v1/watch/{id}`, `DELETE /v1/watch/{id}` | Cloud watches. |
| `GET /v1/alerts?after=<id>` | Alerts raised while the devices were off. |
| `DELETE /v1/owner` | Forget everything and free the relay. |

## Develop

1. Run the relay: `PYTHONPATH=server python -m kriko_cloud`. It listens on `http://127.0.0.1:8080`.
2. Run the relay tests: `pytest server/tests`.

import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { Chat as MistralChat } from '@mistralai/mistralai/sdk/chat.js';
import OpenAI from 'openai';
import { ProviderError } from '@engine/providers';

import { isLocalProvider, OWN_PROVIDER_BASE_URL, type OwnKeySettings, type Settings } from './types';
import { AGENT_LABEL } from './agent';
import { agentComplete, agentHostApis, webChatComplete } from './agents';
import { anthropicComplete, type AnthropicClientLike } from './anthropic';
import { chromeComplete, type LanguageModelApi } from './chrome-ai';
import type { CompleteFn } from './core';
import { googleComplete, type GoogleClientLike } from './google';
import { mistralComplete, type MistralClientLike } from './mistral';
import { openAIComplete, type OpenAIClientLike } from './openai';

function requireKey(settings: OwnKeySettings): string {
  if (isLocalProvider(settings.provider)) return settings.apiKey.trim() || 'local';
  const key = settings.apiKey.trim();
  if (!key) throw new ProviderError(401, `Add your ${settings.provider} API key in Kriko settings.`);
  return key;
}

export function ownComplete(settings: OwnKeySettings): CompleteFn {
  const apiKey = requireKey(settings);
  const model = settings.model.trim();
  if (!model) throw new ProviderError(400, 'Choose a model for this provider.');
  const baseURL = settings.baseUrl.trim() || OWN_PROVIDER_BASE_URL[settings.provider] || '';
  switch (settings.provider) {
    case 'mistral':
      return mistralComplete(
        {
          chat: new MistralChat({ apiKey, ...(baseURL ? { serverURL: baseURL } : {}) }),
        } as unknown as MistralClientLike,
        model,
      );
    case 'anthropic':
      return anthropicComplete(
        new Anthropic({ apiKey, dangerouslyAllowBrowser: true, ...(baseURL ? { baseURL } : {}) }) as unknown as AnthropicClientLike,
        model,
      );
    case 'google':
      return googleComplete(
        new GoogleGenAI({ apiKey }) as unknown as GoogleClientLike,
        model,
      );
    case 'openai':
    case 'openrouter':
    case 'deepseek':
    case 'groq':
    case 'nvidia':
    case 'ollama':
    case 'lmstudio':
    case 'llamacpp':
      return openAIComplete(
        new OpenAI({ apiKey, dangerouslyAllowBrowser: true, ...(baseURL ? { baseURL } : {}) }) as unknown as OpenAIClientLike,
        model,
      );
  }
}

export function completeFor(settings: Settings): CompleteFn {
  if (settings.route === 'chrome') {
    const api = (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;
    if (!api) throw new ProviderError(400, 'Chrome built-in AI is not available in this browser.');
    return chromeComplete(api);
  }
  if (settings.route === 'own') return ownComplete(settings.own);
  if (settings.route === 'agent') return agentComplete(agentHostApis(), settings.agent);
  if (settings.route === 'webai') return webChatComplete(settings.agent.webSite);
  throw new ProviderError(400, 'The Kriko route uses the hosted engine, not a local adapter.');
}

export function providerStatus(settings: Settings): { ready: boolean; detail: string } {
  if (settings.route === 'kriko') return { ready: true, detail: 'Kriko free' };
  if (settings.route === 'chrome') return { ready: true, detail: 'Chrome built-in AI' };
  if (settings.route === 'agent') return { ready: true, detail: `${AGENT_LABEL[settings.agent.id]}${settings.agent.model ? ` · ${settings.agent.model}` : ''}` };
  if (settings.route === 'webai') return { ready: false, detail: 'Web chat (experimental)' };
  if (!isLocalProvider(settings.own.provider) && !settings.own.apiKey.trim()) return { ready: false, detail: 'Add an API key' };
  return { ready: true, detail: `${settings.own.provider} · ${settings.own.model}` };
}

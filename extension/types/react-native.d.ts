declare module 'react-native' {
  export interface TextStyle {
    fontFamily?: string;
    fontSize?: number;
    lineHeight?: number;
    letterSpacing?: number;
    fontVariant?: string[];
    [key: string]: unknown;
  }

  export interface ViewStyle {
    boxShadow?: string;
    [key: string]: unknown;
  }
}

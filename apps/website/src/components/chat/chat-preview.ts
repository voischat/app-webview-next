import type { ChatLocation } from '~/weila/chat-location'

export interface ChatPreviewMedia {
  kind: 'image' | 'video'
  url: string
  poster?: string
}

export interface ChatPreviewLocation {
  kind: 'location'
  location: ChatLocation
}

export type ChatPreviewState = ChatPreviewMedia | ChatPreviewLocation

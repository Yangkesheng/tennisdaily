export interface FeedbackDraft {
  content: string
}

export interface Feedback {
  id: number
  content: string
  status: number
  createdAt?: string
}

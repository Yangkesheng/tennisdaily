import { createFeedbackFromApi } from '../../services/feedback-api-service'
import { requireLoginPage } from '../../services/auth-service'

interface FeedbackInputEvent {
  detail: {
    value: string
  }
}

interface FeedbackData {
  content: string
  isSubmitting: boolean
}

Page({
  data: {
    content: '',
    isSubmitting: false,
  } as FeedbackData,
  contentInputValue: '',
  onContentInput(event: FeedbackInputEvent) {
    // 输入过程中不调用 setData，避免 textarea 重渲染导致 iOS 失焦
    this.contentInputValue = event.detail.value
  },
  syncContentValue(event: FeedbackInputEvent) {
    this.contentInputValue = event.detail.value
    this.setData({ content: event.detail.value })
  },
  async submitFeedback() {
    if (this.data.isSubmitting) {
      return
    }
    if (requireLoginPage()) {
      return
    }

    const content = this.contentInputValue.trim()
    if (!content) {
      wx.showToast({
        title: '请填写反馈内容',
        icon: 'none',
      })
      return
    }

    this.setData({ isSubmitting: true })

    try {
      await createFeedbackFromApi({ content })
      wx.showToast({
        title: '反馈已提交，感谢支持',
        icon: 'success',
      })
      setTimeout(() => {
        wx.navigateBack()
      }, 800)
    } catch (error) {
      wx.showToast({
        title: error instanceof Error ? error.message : '提交失败，请稍后重试',
        icon: 'none',
      })
      this.setData({ isSubmitting: false })
    }
  },
})

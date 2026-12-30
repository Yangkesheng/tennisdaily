
import {
  openOfficialPrivacyContract,
  rejectPendingPrivacyAuthorization,
  resolvePendingPrivacyAuthorization,
} from '../../services/privacy-service'

interface PrivacyDialogExtras {
  handledCurrentPrompt: boolean
}

Component<WechatMiniprogram.IAnyObject, WechatMiniprogram.IAnyObject, WechatMiniprogram.IAnyObject, PrivacyDialogExtras>({
  properties: {
    visible: {
      type: Boolean,
      value: false,
      observer(nextVisible: boolean) {
        if (nextVisible) {
          this.handledCurrentPrompt = false
        }
      },
    },
  },
  methods: {
    noop() {},
    completeAccept() {
      if (this.handledCurrentPrompt) {
        return
      }
      this.handledCurrentPrompt = true
      resolvePendingPrivacyAuthorization('privacy-agree-btn')
      this.triggerEvent('accept')
    },
    onAgreePrivacyAuthorization() {
      this.completeAccept()
    },
    onTapAccept() {
      this.completeAccept()
    },
    reject() {
      if (this.handledCurrentPrompt) {
        return
      }
      this.handledCurrentPrompt = true
      rejectPendingPrivacyAuthorization()
      this.triggerEvent('reject')
    },
    async openPrivacyPolicy() {
      const opened = await openOfficialPrivacyContract()
      if (!opened) {
        this.triggerEvent('openpolicy')
      }
    },
  },
})

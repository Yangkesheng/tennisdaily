.PHONY: dev cloud

dev:
	node scripts/generate-miniprogram-config.js dev

cloud:
	node scripts/generate-miniprogram-config.js cloud

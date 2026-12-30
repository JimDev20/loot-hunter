/** Apps whose built-in browsers block the camera or Google sign-in. */
export const isInAppBrowser = (ua: string) => /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Bytedance/i.test(ua);

const aliOssUnavailable = (): never => {
  throw new Error('ali-oss is not bundled for the web app; media upload stays on the native side')
}

export default aliOssUnavailable

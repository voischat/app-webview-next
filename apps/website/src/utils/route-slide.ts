export function routeDepth(path: string): number {
  return path.split('/').filter(Boolean).length
}

export function pageSlideName(toPath: string, fromPath: string): string {
  return routeDepth(toPath) < routeDepth(fromPath) ? 'page-slide-back' : 'page-slide-forward'
}

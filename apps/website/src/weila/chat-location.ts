export interface ChatCoordinates {
  latitude: number
  longitude: number
}

export interface ChatLocation extends ChatCoordinates {
  name: string
  address: string
  mapUrl?: string
}

export function isValidLocation(location: ChatCoordinates): boolean {
  const { latitude, longitude } = location
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  )
}

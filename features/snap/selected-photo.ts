let selectedPhoto = ''

export function selectBillPhoto(uri: string) {
  selectedPhoto = uri
}

export function selectedBillPhoto() {
  return selectedPhoto
}

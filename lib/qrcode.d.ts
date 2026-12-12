declare module 'qrcode' {
  export function create(value: string, options: { errorCorrectionLevel: 'M' }): { modules: { size: number } }
}

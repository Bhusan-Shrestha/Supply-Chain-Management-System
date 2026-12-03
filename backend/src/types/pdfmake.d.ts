declare module 'pdfmake/build/pdfmake' {
  export const vfs: any;
  export function createPdf(definition: any): any;
}

declare module 'pdfmake/build/vfs_fonts' {
  export const pdfMake: any;
}

declare module 'pdfmake/build/pdfmake' {
  interface PdfMakeDocument {
    getBuffer(): Promise<Uint8Array>
  }

  interface PdfMakeInstance {
    addVirtualFileSystem(vfs: Record<string, string>): void
    createPdf(docDefinition: Record<string, unknown>): PdfMakeDocument
  }

  const pdfMake: PdfMakeInstance
  export default pdfMake
}

declare module 'pdfmake/build/vfs_fonts' {
  const vfs: Record<string, string>
  export default vfs
}

import { Document, Page, StyleSheet, Text, pdf } from "@react-pdf/renderer";

const styles = StyleSheet.create({
  page: {
    padding: 48,
    fontSize: 12,
    lineHeight: 1.6,
    fontFamily: "Helvetica",
  },
  title: {
    fontSize: 16,
    marginBottom: 16,
  },
});

export async function renderReplyPdf(replyText: string) {
  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>Verba Non Dicta</Text>
        <Text>{replyText}</Text>
      </Page>
    </Document>
  );
  return pdf(doc).toBlob();
}

export const pdfHeaders = {
  "Content-Type": "application/pdf",
  "Content-Disposition": 'attachment; filename="verba-non-dicta.pdf"',
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "private, no-store",
};

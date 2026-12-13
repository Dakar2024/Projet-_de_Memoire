const NCBI_ORIGIN = 'https://www.ncbi.nlm.nih.gov'
// Record pages only: a search page (?term=…) would make the reader search again for the variant.
const CLINVAR_RECORD_PATH = /^\/clinvar\/variation\/(\d+)\/?$/
const REFSEQ_RECORD_PATH = /^\/nuccore\/([NX][MR]_\d+(?:\.\d+)?)\/?$/

/** The URL if it is an HTTPS NCBI page matching `path` with no query or fragment, else null (it ends up in an href). */
function ncbiRecord(url: string | null, path: RegExp): URL | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.origin === NCBI_ORIGIN && !parsed.search && !parsed.hash && path.test(parsed.pathname) ? parsed : null
  } catch {
    return null
  }
}

/** Link to the ClinVar page of exactly this variant (`/clinvar/variation/<id>/`), else null. */
export function clinvarLink(url: string | null): string | null {
  return ncbiRecord(url, CLINVAR_RECORD_PATH)?.href ?? null
}

/** Link to the RefSeq page of exactly this transcript (`/nuccore/NM_…`), else null. */
export function refseqLink(url: string | null): string | null {
  return ncbiRecord(url, REFSEQ_RECORD_PATH)?.href ?? null
}

/** Transcript accession (e.g. NM_007294.4) of a RefSeq record link. */
export function refseqAccession(url: string): string | null {
  return ncbiRecord(url, REFSEQ_RECORD_PATH)?.pathname.match(REFSEQ_RECORD_PATH)?.[1] ?? null
}

/** What a cited document is, read from its id: a ClinVar variant, an NCBI Gene summary or a MedGen condition. */
export type SourceKind = 'variant' | 'gene' | 'disease'

const MEDGEN_DOC_ID = /^medgen:(CN?\d+)$/

export function sourceKind(docId: string): SourceKind {
  if (docId.startsWith('gene:')) return 'gene'
  return MEDGEN_DOC_ID.test(docId) ? 'disease' : 'variant'
}

/** Link to the MedGen record of a condition document (`/medgen/<CUI>`), else null. */
export function medgenLink(docId: string): string | null {
  const cui = docId.match(MEDGEN_DOC_ID)?.[1]
  return cui ? `${NCBI_ORIGIN}/medgen/${cui}` : null
}

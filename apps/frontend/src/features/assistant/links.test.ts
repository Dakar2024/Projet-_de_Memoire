import { describe, expect, it } from 'vitest'
import { clinvarLink, medgenLink, refseqAccession, refseqLink, sourceKind } from './links'

describe('clinvarLink', () => {
  it('keeps the page of one ClinVar variant', () => {
    const url = 'https://www.ncbi.nlm.nih.gov/clinvar/variation/17662/'
    expect(clinvarLink(url)).toBe(url)
  })

  it('drops search pages and other NCBI pages: the link must land on the record itself', () => {
    expect(clinvarLink('https://www.ncbi.nlm.nih.gov/clinvar/?term=BRCA1')).toBeNull()
    expect(clinvarLink('https://www.ncbi.nlm.nih.gov/clinvar/variation/17662/?redir=vcv')).toBeNull()
    expect(clinvarLink('https://www.ncbi.nlm.nih.gov/gene/672')).toBeNull()
  })

  it('drops missing, malformed, insecure or foreign links', () => {
    expect(clinvarLink(null)).toBeNull()
    expect(clinvarLink('not a url')).toBeNull()
    expect(clinvarLink('http://www.ncbi.nlm.nih.gov/clinvar/variation/17662/')).toBeNull()
    expect(clinvarLink('javascript:alert(1)')).toBeNull()
    expect(clinvarLink('https://www.ncbi.nlm.nih.gov.evil.example/clinvar/variation/17662/')).toBeNull()
  })
})

describe('refseqLink', () => {
  it('keeps the page of one transcript and drops a nuccore search', () => {
    expect(refseqLink('https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4')).toBe('https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4')
    expect(refseqLink('https://www.ncbi.nlm.nih.gov/nuccore/?term=BRCA1')).toBeNull()
    expect(refseqLink('https://www.ncbi.nlm.nih.gov/nuccore/')).toBeNull()
  })
})

describe('refseqAccession', () => {
  it('reads the transcript accession from the link', () => {
    expect(refseqAccession('https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4')).toBe('NM_007294.4')
    expect(refseqAccession('https://www.ncbi.nlm.nih.gov/nuccore/NM_000518.5/')).toBe('NM_000518.5')
    expect(refseqAccession('https://www.ncbi.nlm.nih.gov/nuccore/')).toBeNull()
  })
})

describe('sourceKind', () => {
  it('tells a ClinVar variant from an NCBI Gene summary and a MedGen condition', () => {
    expect(sourceKind('clinvar:17677')).toBe('variant')
    expect(sourceKind('gene:HBB')).toBe('gene')
    expect(sourceKind('medgen:C0002895')).toBe('disease')
    expect(sourceKind('medgen:CN169374')).toBe('disease')
  })
})

describe('medgenLink', () => {
  it('links a condition document to its MedGen record', () => {
    expect(medgenLink('medgen:C0002895')).toBe('https://www.ncbi.nlm.nih.gov/medgen/C0002895')
  })

  it('gives no link for any other document or a malformed id', () => {
    expect(medgenLink('clinvar:17677')).toBeNull()
    expect(medgenLink('medgen:C0002895/../x')).toBeNull()
    expect(medgenLink('medgen:')).toBeNull()
  })
})

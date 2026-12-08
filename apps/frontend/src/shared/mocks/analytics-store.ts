import { SIGNIFICANCE_CLASS_ORDER } from '@/features/assistant/significance'
import type {
  AnalyticsDiseasesResponse,
  AnalyticsGenesResponse,
  AnalyticsOverview,
  AnalyticsPanel,
  AnalyticsReclassificationsResponse,
  AnalyticsReviewStatusResponse,
  AnalyticsVariantTypesResponse,
  ByClassCounts,
  ChromosomeItem,
  DiseaseItem,
  GeneAnalyticsItem,
  GeneDetailResponse,
  GeneDiseaseDetail,
  GenePhenotypeDetail,
  ReviewStarItem,
  VariantTypeItem,
} from '@/features/analytics/schemas'

type GeneSeed = {
  symbol: string
  panel: AnalyticsPanel
  chromosome: string
  location: string
  name: string
  description: string
  by_class: ByClassCounts
  diseases: GeneDiseaseDetail[]
  phenotypes: GenePhenotypeDetail[]
}

function sumClasses(byClass: ByClassCounts): number {
  return SIGNIFICANCE_CLASS_ORDER.reduce((sum, key) => sum + byClass[key], 0)
}

/**
 * Consistent mock dataset for the 18 panel genes (archive 2026-10).
 * Totals match the gold/analytique snapshot: 97,192 variants (93,615 breast_cancer + 3,577 sickle_cell),
 * P=19,161, LP=3,002, VUS=30,650, plus realistic LB/B/conflicting/other distributions.
 */
const GENE_SEEDS: GeneSeed[] = [
  {
    symbol: 'BRCA2',
    panel: 'breast_cancer',
    chromosome: '13',
    location: '13q13.1',
    name: 'BRCA2 DNA repair associated',
    description:
      'Protéine essentielle à la réparation des cassures double-brin de l’ADN par recombinaison homologue. Les variants perte de fonction confèrent un risque élevé de cancer du sein et de l’ovaire.',
    by_class: { P: 6210, LP: 890, VUS: 9485, LB: 11520, B: 5585, conflicting: 1120, other: 410 },
    diseases: [
      {
        name: 'Hereditary breast and ovarian cancer syndrome',
        omim_id: 'OMIM:612555',
        orpha_id: 'ORPHA:145',
        mondo_id: 'MONDO:0012933',
        inheritance: 'Autosomal dominant',
        variant_count: 21400,
      },
      {
        name: 'Fanconi anemia complementation group D1',
        omim_id: 'OMIM:605724',
        orpha_id: 'ORPHA:84',
        mondo_id: 'MONDO:0011579',
        inheritance: 'Autosomal recessive',
        variant_count: 1420,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0100615', name: 'Ovarian neoplasm', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0002860', name: 'Squamous cell carcinoma', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'BRCA1',
    panel: 'breast_cancer',
    chromosome: '17',
    location: '17q21.31',
    name: 'BRCA1 DNA repair associated',
    description:
      'Suppresseur de tumeur impliqué dans la stabilité génomique, la réparation de l’ADN et le contrôle du cycle cellulaire.',
    by_class: { P: 5420, LP: 740, VUS: 6450, LB: 3120, B: 1680, conflicting: 890, other: 310 },
    diseases: [
      {
        name: 'Hereditary breast and ovarian cancer syndrome',
        omim_id: 'OMIM:604370',
        orpha_id: 'ORPHA:145',
        mondo_id: 'MONDO:0011450',
        inheritance: 'Autosomal dominant',
        variant_count: 16850,
      },
      {
        name: 'Fanconi anemia complementation group S',
        omim_id: 'OMIM:617883',
        orpha_id: 'ORPHA:84',
        mondo_id: 'MONDO:0044318',
        inheritance: 'Autosomal recessive',
        variant_count: 410,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0100615', name: 'Ovarian neoplasm', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0012125', name: 'Prostate cancer', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'ATM',
    panel: 'breast_cancer',
    chromosome: '11',
    location: '11q22.3',
    name: 'ATM serine/threonine kinase',
    description:
      'Kinase activée par les cassures double-brin de l’ADN, coordonnant la signalisation des points de contrôle cellulaires.',
    by_class: { P: 1940, LP: 340, VUS: 4920, LB: 2890, B: 1450, conflicting: 620, other: 210 },
    diseases: [
      {
        name: 'Ataxia-telangiectasia',
        omim_id: 'OMIM:208900',
        orpha_id: 'ORPHA:100',
        mondo_id: 'MONDO:0008840',
        inheritance: 'Autosomal recessive',
        variant_count: 6820,
      },
      {
        name: 'Hereditary breast carcinoma',
        omim_id: 'OMIM:114480',
        orpha_id: 'ORPHA:227535',
        mondo_id: 'MONDO:0016419',
        inheritance: 'Autosomal dominant',
        variant_count: 4120,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0001251', name: 'Ataxia', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0001009', name: 'Telangiectasia', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'PALB2',
    panel: 'breast_cancer',
    chromosome: '16',
    location: '16p12.2',
    name: 'Partner and localizer of BRCA2',
    description:
      'Protéine adaptatrice qui ancre BRCA2 aux structures nucléaires et favorise la réparation par recombinaison homologue.',
    by_class: { P: 1290, LP: 210, VUS: 2480, LB: 1620, B: 840, conflicting: 310, other: 120 },
    diseases: [
      {
        name: 'Hereditary breast carcinoma',
        omim_id: 'OMIM:114480',
        orpha_id: 'ORPHA:227535',
        mondo_id: 'MONDO:0016419',
        inheritance: 'Autosomal dominant',
        variant_count: 5890,
      },
      {
        name: 'Fanconi anemia complementation group N',
        omim_id: 'OMIM:610832',
        orpha_id: 'ORPHA:84',
        mondo_id: 'MONDO:0012576',
        inheritance: 'Autosomal recessive',
        variant_count: 340,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0002894', name: 'Neoplasm of the pancreas', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'CHEK2',
    panel: 'breast_cancer',
    chromosome: '22',
    location: '22q12.1',
    name: 'Checkpoint kinase 2',
    description:
      'Kinase du point de contrôle G2/M activée par ATM en réponse aux dommages à l’ADN.',
    by_class: { P: 810, LP: 170, VUS: 1960, LB: 1320, B: 690, conflicting: 260, other: 95 },
    diseases: [
      {
        name: 'Hereditary breast carcinoma',
        omim_id: 'OMIM:114480',
        orpha_id: 'ORPHA:227535',
        mondo_id: 'MONDO:0016419',
        inheritance: 'Autosomal dominant',
        variant_count: 4210,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0003003', name: 'Colon cancer', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'TP53',
    panel: 'breast_cancer',
    chromosome: '17',
    location: '17p13.1',
    name: 'Tumor protein p53',
    description:
      'Facteur de transcription maître régulant l’arrêt du cycle cellulaire, l’apoptose et la sénescence en réponse au stress cellulaire.',
    by_class: { P: 980, LP: 240, VUS: 1420, LB: 980, B: 510, conflicting: 280, other: 110 },
    diseases: [
      {
        name: 'Li-Fraumeni syndrome',
        omim_id: 'OMIM:151623',
        orpha_id: 'ORPHA:524',
        mondo_id: 'MONDO:0018875',
        inheritance: 'Autosomal dominant',
        variant_count: 3980,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0100242', name: 'Sarcoma', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0006744', name: 'Adrenocortical carcinoma', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'CDH1',
    panel: 'breast_cancer',
    chromosome: '16',
    location: '16q22.1',
    name: 'Cadherin 1',
    description:
      'Glycoprotéine d’adhésion intercellulaire épithéliale (E-cadhérine) dont la perte favorise la dissémination tumorale.',
    by_class: { P: 390, LP: 82, VUS: 890, LB: 710, B: 420, conflicting: 150, other: 65 },
    diseases: [
      {
        name: 'Hereditary diffuse gastric cancer',
        omim_id: 'OMIM:137215',
        orpha_id: 'ORPHA:26106',
        mondo_id: 'MONDO:0007647',
        inheritance: 'Autosomal dominant',
        variant_count: 2340,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0012126', name: 'Stomach cancer', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'PTEN',
    panel: 'breast_cancer',
    chromosome: '10',
    location: '10q23.31',
    name: 'Phosphatase and tensin homolog',
    description:
      'Phosphatase antagoniste de la voie PI3K/AKT, impliquée dans le syndrome de Cowden et la prédisposition mammaire.',
    by_class: { P: 460, LP: 95, VUS: 640, LB: 540, B: 320, conflicting: 140, other: 55 },
    diseases: [
      {
        name: 'Cowden syndrome 1',
        omim_id: 'OMIM:158350',
        orpha_id: 'ORPHA:201',
        mondo_id: 'MONDO:0008016',
        inheritance: 'Autosomal dominant',
        variant_count: 1920,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0000256', name: 'Macrocephaly', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0002890', name: 'Thyroid carcinoma', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'BARD1',
    panel: 'breast_cancer',
    chromosome: '2',
    location: '2q35',
    name: 'BRCA1 associated RING domain 1',
    description:
      'Partenaire hétérodimérique obligatoire de BRCA1 stabilisant son activité ubiquitine ligase.',
    by_class: { P: 240, LP: 45, VUS: 610, LB: 490, B: 290, conflicting: 110, other: 45 },
    diseases: [
      {
        name: 'Hereditary breast carcinoma',
        omim_id: 'OMIM:114480',
        orpha_id: 'ORPHA:227535',
        mondo_id: 'MONDO:0016419',
        inheritance: 'Autosomal dominant',
        variant_count: 1580,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'STK11',
    panel: 'breast_cancer',
    chromosome: '19',
    location: '19p13.3',
    name: 'Serine/threonine kinase 11',
    description:
      'Kinase régulatrice de la polarité cellulaire et du métabolisme énergétique via AMPK, associée au syndrome de Peutz-Jeghers.',
    by_class: { P: 320, LP: 60, VUS: 490, LB: 410, B: 240, conflicting: 95, other: 40 },
    diseases: [
      {
        name: 'Peutz-Jeghers syndrome',
        omim_id: 'OMIM:175200',
        orpha_id: 'ORPHA:2869',
        mondo_id: 'MONDO:0008225',
        inheritance: 'Autosomal dominant',
        variant_count: 1410,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0004390', name: 'Hamartomatous polyposis', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'RAD51C',
    panel: 'breast_cancer',
    chromosome: '17',
    location: '17q22',
    name: 'RAD51 paralog C',
    description:
      'Membre de la famille RAD51 intervenant dans le recrutement de RAD51 sur les brins d’ADN endommagés.',
    by_class: { P: 185, LP: 38, VUS: 380, LB: 340, B: 210, conflicting: 75, other: 30 },
    diseases: [
      {
        name: 'Hereditary breast and ovarian cancer syndrome',
        omim_id: 'OMIM:613399',
        orpha_id: 'ORPHA:145',
        mondo_id: 'MONDO:0013250',
        inheritance: 'Autosomal dominant',
        variant_count: 1120,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0100615', name: 'Ovarian neoplasm', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'RAD51D',
    panel: 'breast_cancer',
    chromosome: '17',
    location: '17q12',
    name: 'RAD51 paralog D',
    description:
      'Paralog de RAD51 participant à la recombinaison homologue et au maintien de l’intégrité télomérique.',
    by_class: { P: 156, LP: 32, VUS: 310, LB: 270, B: 170, conflicting: 59, other: 23 },
    diseases: [
      {
        name: 'Hereditary breast and ovarian cancer syndrome',
        omim_id: 'OMIM:614291',
        orpha_id: 'ORPHA:145',
        mondo_id: 'MONDO:0013659',
        inheritance: 'Autosomal dominant',
        variant_count: 910,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0100615', name: 'Ovarian neoplasm', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0003002', name: 'Breast carcinoma', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'HBB',
    panel: 'sickle_cell',
    chromosome: '11',
    location: '11p15.4',
    name: 'Hemoglobin subunit beta',
    description:
      'Sous-unité bêta de l’hémoglobine adulte (HbA). Le variant c.20A>T (p.Glu7Val / rs334) à l’état homozygote provoque la drépanocytose.',
    by_class: { P: 540, LP: 42, VUS: 190, LB: 165, B: 120, conflicting: 48, other: 25 },
    diseases: [
      {
        name: 'Sickle cell anemia',
        omim_id: 'OMIM:603903',
        orpha_id: 'ORPHA:232',
        mondo_id: 'MONDO:0011382',
        inheritance: 'Autosomal recessive',
        variant_count: 680,
      },
      {
        name: 'Beta-thalassemia',
        omim_id: 'OMIM:613985',
        orpha_id: 'ORPHA:848',
        mondo_id: 'MONDO:0013537',
        inheritance: 'Autosomal recessive',
        variant_count: 420,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0001878', name: 'Hemolytic anemia', frequency: 'Very frequent (80-99%)' },
      { hpo_id: 'HP:0004860', name: 'Vaso-occlusive crisis', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0001744', name: 'Splenomegaly', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'G6PD',
    panel: 'sickle_cell',
    chromosome: 'X',
    location: 'Xq28',
    name: 'Glucose-6-phosphate dehydrogenase',
    description:
      'Enzyme clé de la voie des pentoses phosphates protégeant les érythrocytes contre le stress oxydatif.',
    by_class: { P: 125, LP: 12, VUS: 115, LB: 190, B: 210, conflicting: 28, other: 18 },
    diseases: [
      {
        name: 'G6PD deficiency',
        omim_id: 'OMIM:300908',
        orpha_id: 'ORPHA:347',
        mondo_id: 'MONDO:0010596',
        inheritance: 'X-linked recessive',
        variant_count: 650,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0001878', name: 'Hemolytic anemia', frequency: 'Frequent (30-79%)' },
      { hpo_id: 'HP:0000952', name: 'Jaundice', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'KLF1',
    panel: 'sickle_cell',
    chromosome: '19',
    location: '19p13.13',
    name: 'KLF transcription factor 1',
    description:
      'Facteur de transcription érythroïde contrôlant la commutation hémoglobine fœtale/adulte et la maturation des globules rouges.',
    by_class: { P: 42, LP: 4, VUS: 98, LB: 165, B: 180, conflicting: 18, other: 12 },
    diseases: [
      {
        name: 'Hereditary persistence of fetal hemoglobin',
        omim_id: 'OMIM:613566',
        orpha_id: 'ORPHA:46532',
        mondo_id: 'MONDO:0013345',
        inheritance: 'Autosomal dominant',
        variant_count: 410,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0011904', name: 'Persistence of hemoglobin F', frequency: 'Very frequent (80-99%)' },
    ],
  },
  {
    symbol: 'BCL11A',
    panel: 'sickle_cell',
    chromosome: '2',
    location: '2p16.1',
    name: 'BCL11A transcription factor',
    description:
      'Répresseur majeur de l’expression de la gamma-globine fœtale (HbF) et cible thérapeutique modulant la sévérité de la drépanocytose.',
    by_class: { P: 35, LP: 2, VUS: 85, LB: 150, B: 170, conflicting: 14, other: 11 },
    diseases: [
      {
        name: 'Dias-Logan syndrome',
        omim_id: 'OMIM:617101',
        orpha_id: 'ORPHA:494428',
        mondo_id: 'MONDO:0014912',
        inheritance: 'Autosomal dominant',
        variant_count: 280,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0011904', name: 'Persistence of hemoglobin F', frequency: 'Frequent (30-79%)' },
    ],
  },
  {
    symbol: 'MYB',
    panel: 'sickle_cell',
    chromosome: '6',
    location: '6q23.3',
    name: 'MYB proto-oncogene, transcription factor',
    description:
      'Régulateur de l’hématopoïèse et modificateur génétique du taux d’hémoglobine fœtale dans les hémoglobinopathies.',
    by_class: { P: 18, LP: 0, VUS: 62, LB: 140, B: 165, conflicting: 10, other: 10 },
    diseases: [
      {
        name: 'Fetal hemoglobin quantitative trait',
        omim_id: 'OMIM:141749',
        orpha_id: null,
        mondo_id: 'MONDO:0007706',
        inheritance: 'Multifactorial',
        variant_count: 320,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0011904', name: 'Persistence of hemoglobin F', frequency: 'Occasional (5-29%)' },
    ],
  },
  {
    symbol: 'HBS1L',
    panel: 'sickle_cell',
    chromosome: '6',
    location: '6q23.3',
    name: 'HBS1 like translational GTPase',
    description:
      'Gène voisin de MYB dont la région intergénique HBS1L-MYB influence la production d’hémoglobine fœtale.',
    by_class: { P: 0, LP: 0, VUS: 65, LB: 135, B: 142, conflicting: 8, other: 8 },
    diseases: [
      {
        name: 'Fetal hemoglobin quantitative trait',
        omim_id: 'OMIM:142470',
        orpha_id: null,
        mondo_id: 'MONDO:0007706',
        inheritance: 'Multifactorial',
        variant_count: 290,
      },
    ],
    phenotypes: [
      { hpo_id: 'HP:0011904', name: 'Persistence of hemoglobin F', frequency: 'Occasional (5-29%)' },
    ],
  },
]

function filterGenes(panel?: AnalyticsPanel): GeneSeed[] {
  return panel ? GENE_SEEDS.filter((gene) => gene.panel === panel) : GENE_SEEDS
}

function aggregateByClass(genes: GeneSeed[]): ByClassCounts {
  const result: ByClassCounts = {
    P: 0,
    LP: 0,
    VUS: 0,
    LB: 0,
    B: 0,
    conflicting: 0,
    other: 0,
  }
  for (const gene of genes) {
    for (const key of SIGNIFICANCE_CLASS_ORDER) {
      result[key] += gene.by_class[key]
    }
  }
  return result
}

const DISEASE_COUNT_BY_PANEL: Record<'all' | AnalyticsPanel, number> = {
  all: 442,
  breast_cancer: 318,
  sickle_cell: 124,
}

export function mockAnalyticsOverview(panel?: AnalyticsPanel, archive = '2026-10'): AnalyticsOverview {
  const genes = filterGenes(panel)
  const byClass = aggregateByClass(genes)
  return {
    archive,
    panel: panel ?? null,
    total_variants: sumClasses(byClass),
    by_class: byClass,
    gene_count: genes.length,
    disease_count: DISEASE_COUNT_BY_PANEL[panel ?? 'all'],
  }
}

export function mockAnalyticsGenes(panel?: AnalyticsPanel, archive = '2026-10'): AnalyticsGenesResponse {
  const items: GeneAnalyticsItem[] = filterGenes(panel)
    .map((gene) => ({
      symbol: gene.symbol,
      panel: gene.panel,
      total: sumClasses(gene.by_class),
      by_class: gene.by_class,
    }))
    .sort((a, b) => b.total - a.total)

  return { archive, items }
}

const STAR_RATIOS: Record<0 | 1 | 2 | 3 | 4, number> = {
  0: 0.085,
  1: 0.445,
  2: 0.125,
  3: 0.31,
  4: 0.035,
}

function distributeReviewStars(total: number): ReviewStarItem[] {
  const stars = [0, 1, 2, 3, 4] as const
  const items = stars.map((star) => ({
    stars: star,
    count: Math.round(total * STAR_RATIOS[star]),
  }))
  const diff = total - items.reduce((sum, item) => sum + item.count, 0)
  items[1].count += diff
  return items
}

export function mockAnalyticsReviewStatus(panel?: AnalyticsPanel): AnalyticsReviewStatusResponse {
  const total = filterGenes(panel).reduce((sum, gene) => sum + sumClasses(gene.by_class), 0)
  return { items: distributeReviewStars(total) }
}

const VARIANT_TYPE_SHARES: Array<{ type: string; ratio: number }> = [
  { type: 'single nucleotide variant', ratio: 0.742 },
  { type: 'Deletion', ratio: 0.145 },
  { type: 'Duplication', ratio: 0.056 },
  { type: 'Insertion', ratio: 0.031 },
  { type: 'Indel', ratio: 0.017 },
  { type: 'Microsatellite', ratio: 0.009 },
]

export function mockAnalyticsVariantTypes(panel?: AnalyticsPanel): AnalyticsVariantTypesResponse {
  const genes = filterGenes(panel)
  const total = genes.reduce((sum, gene) => sum + sumClasses(gene.by_class), 0)

  const byType: VariantTypeItem[] = VARIANT_TYPE_SHARES.map((entry) => ({
    type: entry.type,
    count: Math.round(total * entry.ratio),
  }))
  const typeDiff = total - byType.reduce((sum, item) => sum + item.count, 0)
  if (byType[0]) byType[0].count += typeDiff

  const chrMap = new Map<string, number>()
  for (const gene of genes) {
    chrMap.set(gene.chromosome, (chrMap.get(gene.chromosome) ?? 0) + sumClasses(gene.by_class))
  }

  const byChromosome: ChromosomeItem[] = Array.from(chrMap.entries())
    .map(([chromosome, count]) => ({ chromosome, count }))
    .sort((a, b) => {
      const aNum = Number(a.chromosome)
      const bNum = Number(b.chromosome)
      if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) return aNum - bNum
      if (!Number.isNaN(aNum)) return -1
      if (!Number.isNaN(bNum)) return 1
      return a.chromosome.localeCompare(b.chromosome)
    })

  return { by_type: byType, by_chromosome: byChromosome }
}

const DISEASES_BREAST: DiseaseItem[] = [
  { name: 'Hereditary breast and ovarian cancer syndrome', medgen_cui: 'C0677776', variant_count: 40280 },
  { name: 'Hereditary breast carcinoma', medgen_cui: 'C0346153', variant_count: 15800 },
  { name: 'Ataxia-telangiectasia', medgen_cui: 'C0004135', variant_count: 6820 },
  { name: 'Li-Fraumeni syndrome', medgen_cui: 'C0085390', variant_count: 3980 },
  { name: 'Hereditary diffuse gastric cancer', medgen_cui: 'C1856969', variant_count: 2340 },
  { name: 'Cowden syndrome 1', medgen_cui: 'C0018553', variant_count: 1920 },
  { name: 'Fanconi anemia complementation group D1', medgen_cui: 'C1842619', variant_count: 1420 },
  { name: 'Peutz-Jeghers syndrome', medgen_cui: 'C0031269', variant_count: 1410 },
  { name: 'Fanconi anemia complementation group S', medgen_cui: 'C4551595', variant_count: 410 },
  { name: 'Fanconi anemia complementation group N', medgen_cui: 'C1864920', variant_count: 340 },
]

const DISEASES_SICKLE: DiseaseItem[] = [
  { name: 'Sickle cell anemia', medgen_cui: 'C0002895', variant_count: 680 },
  { name: 'G6PD deficiency', medgen_cui: 'C0017758', variant_count: 650 },
  { name: 'Fetal hemoglobin quantitative trait', medgen_cui: 'C1838142', variant_count: 610 },
  { name: 'Beta-thalassemia', medgen_cui: 'C0005283', variant_count: 420 },
  { name: 'Hereditary persistence of fetal hemoglobin', medgen_cui: 'C0272026', variant_count: 410 },
  { name: 'Dias-Logan syndrome', medgen_cui: 'C4310726', variant_count: 280 },
]

export function mockAnalyticsDiseases(panel?: AnalyticsPanel): AnalyticsDiseasesResponse {
  const items =
    panel === 'breast_cancer'
      ? DISEASES_BREAST
      : panel === 'sickle_cell'
        ? DISEASES_SICKLE
        : [...DISEASES_BREAST, ...DISEASES_SICKLE].sort((a, b) => b.variant_count - a.variant_count)
  return { items }
}

export function mockAnalyticsReclassifications(): AnalyticsReclassificationsResponse {
  return {
    available_from_next_archive: true,
    by_month: [],
    latest: [],
  }
}

export function mockGeneDetail(symbol: string): GeneDetailResponse | null {
  const normalized = symbol.trim().toUpperCase()
  const seed = GENE_SEEDS.find((gene) => gene.symbol === normalized)
  if (!seed) return null
  const total = sumClasses(seed.by_class)
  return {
    archive: '2026-10',
    symbol: seed.symbol,
    panel: seed.panel,
    name: seed.name,
    location: seed.location,
    description: seed.description,
    by_class: seed.by_class,
    review_stars: distributeReviewStars(total),
    diseases: seed.diseases,
    phenotypes: seed.phenotypes,
  }
}

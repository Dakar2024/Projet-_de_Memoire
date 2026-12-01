-- Schéma idempotent de la base vectorielle, rejoué à chaque démarrage ; mots de passe lus par \getenv.
\set ON_ERROR_STOP on
-- Instruction en échec jamais journalisée : elle pourrait contenir un mot de passe.
SET log_min_error_statement = panic;

\getenv indexer_password RAG_INDEXER_PASSWORD
\getenv reader_password RAG_READER_PASSWORD
-- Variable absente : erreur SQL volontaire (`\quit` terminerait psql en succès).
\if :{?indexer_password}
\else
  \echo 'RAG_INDEXER_PASSWORD absente'
  DO $$ BEGIN RAISE EXCEPTION 'RAG_INDEXER_PASSWORD absente'; END $$;
\endif
\if :{?reader_password}
\else
  \echo 'RAG_READER_PASSWORD absente'
  DO $$ BEGIN RAISE EXCEPTION 'RAG_READER_PASSWORD absente'; END $$;
\endif

CREATE EXTENSION IF NOT EXISTS vector;

-- Moindre privilège : rag_indexer écrit les lignes, rag_reader les lit ; aucun ne modifie le schéma.
SELECT format('CREATE ROLE rag_indexer LOGIN PASSWORD %L', :'indexer_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rag_indexer') \gexec
SELECT format('CREATE ROLE rag_reader LOGIN PASSWORD %L', :'reader_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rag_reader') \gexec
ALTER ROLE rag_indexer PASSWORD :'indexer_password';
ALTER ROLE rag_reader PASSWORD :'reader_password';

-- Attributs rétablis à chaque démarrage, même après une modification manuelle.
ALTER ROLE rag_indexer NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION LOGIN;
ALTER ROLE rag_reader  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION LOGIN;

-- Ni tables temporaires ni création d'objets pour quiconque n'en a pas besoin.
REVOKE TEMPORARY, CREATE ON DATABASE rag FROM PUBLIC;
-- Bases d'administration fermées aux comptes applicatifs.
REVOKE CONNECT, TEMPORARY ON DATABASE postgres, template1 FROM PUBLIC;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO rag_indexer, rag_reader;

CREATE TABLE IF NOT EXISTS rag_documents (
    panel                 text        NOT NULL,
    doc_id                text        NOT NULL,
    chunk_id              text        NOT NULL,
    doc_type              text        NOT NULL,
    text                  text        NOT NULL,
    gene_symbol           text,
    clinical_significance text,
    review_status         text,
    rs_dbsnp              bigint,
    hgvs_c                text,
    hgvs_p                text,
    clinvar_variation_id  text,
    clinvar_url           text,
    refseq_url            text,
    source_version        text,
    collected_at          text,
    embedding             vector(768) NOT NULL,
    embedding_model       text        NOT NULL,
    indexed_at            timestamptz NOT NULL DEFAULT now(),
    generation_from       integer     NOT NULL,
    generation_to         integer,
    PRIMARY KEY (panel, doc_id, generation_from),
    CONSTRAINT rag_documents_generation_order CHECK (generation_to IS NULL OR generation_to > generation_from)
);

-- Migration des bases antérieures aux générations (19/11/2026) : les lignes existantes forment la génération 1,
-- publiée telle quelle. Le pointeur n'est amorcé qu'à la création de sa table : amorcé à chaque démarrage, il
-- publierait la génération incomplète d'un premier run échoué.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_name = 'rag_documents' AND column_name = 'generation_from') THEN
        ALTER TABLE rag_documents ADD COLUMN generation_from integer NOT NULL DEFAULT 1;
        ALTER TABLE rag_documents ALTER COLUMN generation_from DROP DEFAULT;
        ALTER TABLE rag_documents ADD COLUMN generation_to integer;
        ALTER TABLE rag_documents
            DROP CONSTRAINT rag_documents_pkey,
            ADD PRIMARY KEY (panel, doc_id, generation_from),
            ADD CONSTRAINT rag_documents_generation_order
                CHECK (generation_to IS NULL OR generation_to > generation_from);
    END IF;
    -- Lien RefSeq des fiches variants (01/12/2026) : rempli à la prochaine indexation.
    ALTER TABLE rag_documents ADD COLUMN IF NOT EXISTS refseq_url text;
    IF to_regclass('rag_index_generation') IS NULL THEN
        CREATE TABLE rag_index_generation (
            panel     text    PRIMARY KEY,
            published integer NOT NULL CHECK (published > 0)
        );
        INSERT INTO rag_index_generation (panel, published) SELECT DISTINCT panel, 1 FROM rag_documents;
    END IF;
END
$$;

-- Au plus une version courante par document : un retrait oublié avant insertion échoue au lieu de dupliquer.
CREATE UNIQUE INDEX IF NOT EXISTS rag_documents_current
    ON rag_documents (panel, doc_id) WHERE generation_to IS NULL;

-- Seule lecture de l'API : la génération publiée de chaque panel, jamais celle en construction.
-- Pointeurs lus par une sous-requête non corrélée, évaluée une fois : une jointure (ou un CTE) rend le parcours
-- exact non parallèle, 2,0 s au lieu de 0,83 s mesurés le 19/11/2026 ; un panel sans pointeur reste invisible.
CREATE OR REPLACE VIEW rag_documents_live AS
SELECT d.panel, d.doc_id, d.chunk_id, d.doc_type, d.text, d.gene_symbol, d.clinical_significance,
       d.review_status, d.rs_dbsnp, d.hgvs_c, d.hgvs_p, d.clinvar_variation_id, d.clinvar_url,
       d.source_version, d.collected_at, d.embedding, d.embedding_model, d.indexed_at, d.refseq_url
FROM rag_documents d
WHERE d.generation_from <= ((SELECT jsonb_object_agg(panel, published) FROM rag_index_generation) ->> d.panel)::integer
  AND (d.generation_to IS NULL
       OR d.generation_to > ((SELECT jsonb_object_agg(panel, published) FROM rag_index_generation) ->> d.panel)::integer);

CREATE INDEX IF NOT EXISTS rag_documents_embedding_hnsw
    ON rag_documents USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS rag_documents_gene_symbol ON rag_documents (gene_symbol);
CREATE INDEX IF NOT EXISTS rag_documents_clinical_significance ON rag_documents (clinical_significance);
CREATE INDEX IF NOT EXISTS rag_documents_rs_dbsnp ON rag_documents (rs_dbsnp);
CREATE INDEX IF NOT EXISTS rag_documents_hgvs_c ON rag_documents (hgvs_c);
CREATE INDEX IF NOT EXISTS rag_documents_hgvs_p ON rag_documents (hgvs_p);

-- Une seule transaction : les droits ne disparaissent jamais pendant un redémarrage.
BEGIN;
REVOKE ALL ON rag_documents, rag_index_generation, rag_documents_live FROM PUBLIC, rag_indexer, rag_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON rag_documents TO rag_indexer;
GRANT SELECT, INSERT, UPDATE ON rag_index_generation TO rag_indexer;
-- rag_reader ne lit que la vue : une génération non publiée lui reste invisible.
GRANT SELECT ON rag_documents_live TO rag_reader;
COMMIT;

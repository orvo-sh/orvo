DO $$
BEGIN
  -- PgBoss initializes its own schema on fresh installs.
  IF to_regclass('pgboss.version') IS NULL THEN
    RETURN;
  END IF;

  LOCK TABLE pgboss.version IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM pgboss.version) THEN
    RETURN;
  END IF;

  -- The 26-to-27 migration introduced BAM and job grouping.
  -- Only restore the metadata for the schema identified in production.
  IF to_regclass('pgboss.bam') IS NOT NULL
    AND to_regprocedure('pgboss.job_table_format(text,text)') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('pgboss.version')
        AND attname = 'bam_on' AND NOT attisdropped
    )
    AND (
      SELECT count(*) FROM pg_attribute
      WHERE attrelid = to_regclass('pgboss.job')
        AND attname IN ('group_id', 'group_tier') AND NOT attisdropped
    ) = 2
  THEN
    INSERT INTO pgboss.version (version) VALUES (27);
  ELSE
    RAISE EXCEPTION 'Cannot restore pg-boss metadata for an unrecognized schema';
  END IF;
END
$$;

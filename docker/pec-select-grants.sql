BEGIN;
SELECT pg_advisory_xact_lock(1984132054);
DO $guard$
BEGIN
  IF current_database() <> 'esus' OR
    (SELECT shobj_description(oid,'pg_authid') FROM pg_roles
      WHERE rolname='sus_analytics_web_anton254') IS DISTINCT FROM 'DM Saúde SUS Analytics Web on Anton-254' THEN
    RAISE EXCEPTION 'Identidade do banco ou da conta local incompatível.';
  END IF;
END
$guard$;
ALTER ROLE sus_analytics_web_anton254 IN DATABASE esus SET default_transaction_read_only = on;
GRANT USAGE ON SCHEMA public TO sus_analytics_web_anton254;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO sus_analytics_web_anton254;
DO $defaults$
DECLARE owner_name text;
BEGIN
  FOR owner_name IN
    SELECT DISTINCT pg_get_userbyid(relowner) FROM pg_class
    WHERE relnamespace='public'::regnamespace AND relkind IN ('r','v','m','f')
  LOOP
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT ON TABLES TO sus_analytics_web_anton254', owner_name);
  END LOOP;
END
$defaults$;
COMMIT;

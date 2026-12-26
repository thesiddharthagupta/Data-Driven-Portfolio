DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.contact_messages'::regclass
          AND conname = 'contact_messages_name_length_check'
    ) THEN
        ALTER TABLE public.contact_messages
            ADD CONSTRAINT contact_messages_name_length_check
            CHECK (char_length(btrim(name)) BETWEEN 1 AND 100) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.contact_messages'::regclass
          AND conname = 'contact_messages_email_length_check'
    ) THEN
        ALTER TABLE public.contact_messages
            ADD CONSTRAINT contact_messages_email_length_check
            CHECK (char_length(btrim(email)) BETWEEN 1 AND 254) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.contact_messages'::regclass
          AND conname = 'contact_messages_message_length_check'
    ) THEN
        ALTER TABLE public.contact_messages
            ADD CONSTRAINT contact_messages_message_length_check
            CHECK (char_length(btrim(message)) BETWEEN 10 AND 2000) NOT VALID;
    END IF;
END
$$;

-- Optional global quota. Because it is not scoped to a verified sender, an
-- attacker could use up the quota and block legitimate contact submissions.
--
-- CREATE OR REPLACE FUNCTION public.enforce_contact_messages_minute_limit()
-- RETURNS trigger
-- LANGUAGE plpgsql
-- AS $function$
-- DECLARE
--     recent_insert_count integer;
-- BEGIN
--     PERFORM pg_advisory_xact_lock(hashtext('contact_messages_minute_quota'));
--     SELECT count(*) INTO recent_insert_count
--     FROM public.contact_messages
--     WHERE created_at > now() - interval '1 minute';
--
--     IF recent_insert_count >= 10 THEN
--         RAISE EXCEPTION 'Contact message rate limit exceeded';
--     END IF;
--
--     RETURN NEW;
-- END
-- $function$;
--
-- DROP TRIGGER IF EXISTS contact_messages_minute_limit ON public.contact_messages;
-- CREATE TRIGGER contact_messages_minute_limit
--     BEFORE INSERT ON public.contact_messages
--     FOR EACH ROW
--     EXECUTE FUNCTION public.enforce_contact_messages_minute_limit();

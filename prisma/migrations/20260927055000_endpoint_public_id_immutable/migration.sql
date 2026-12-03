-- Endpoint public IDs are canonical external identities and must never change.
CREATE OR REPLACE FUNCTION prevent_endpoint_public_id_update()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.public_id IS DISTINCT FROM OLD.public_id THEN
        RAISE EXCEPTION 'Endpoint public_id is immutable'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER endpoints_public_id_immutable
BEFORE UPDATE OF public_id ON endpoints
FOR EACH ROW
EXECUTE FUNCTION prevent_endpoint_public_id_update();

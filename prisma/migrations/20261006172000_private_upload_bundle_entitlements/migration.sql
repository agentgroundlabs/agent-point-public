ALTER TABLE character_assets ADD COLUMN expires_at TIMESTAMPTZ(3);
ALTER TABLE product_usage ADD COLUMN included_replies INTEGER NOT NULL DEFAULT 0 CHECK (included_replies >= 0);
ALTER TABLE product_usage ADD COLUMN bundle_usage_id TEXT;
CREATE INDEX product_usage_bundle_state_idx ON product_usage(bundle_usage_id,status);
CREATE INDEX character_assets_expiry_idx ON character_assets(expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE public.referral_settings (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), enabled boolean NOT NULL DEFAULT true, default_commission_pct numeric NOT NULL DEFAULT 10 CHECK (default_commission_pct BETWEEN 0 AND 100), referee_discount_pct numeric NOT NULL DEFAULT 10 CHECK (referee_discount_pct BETWEEN 0 AND 100), updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.referral_settings (id) VALUES (1);
CREATE TABLE public.referral_codes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{4,20}$'), owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE, kind text NOT NULL DEFAULT 'referral' CHECK (kind IN ('referral','festival')), title text NOT NULL DEFAULT '', discount_pct numeric CHECK (discount_pct BETWEEN 0 AND 100), commission_pct numeric CHECK (commission_pct BETWEEN 0 AND 100), starts_at timestamptz, ends_at timestamptz, max_uses int CHECK (max_uses > 0), is_active boolean NOT NULL DEFAULT true, created_by uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX referral_codes_one_per_user ON public.referral_codes(owner_user_id) WHERE created_by = owner_user_id;
CREATE TABLE public.affiliate_commission_overrides (user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE, commission_pct numeric NOT NULL CHECK (commission_pct BETWEEN 0 AND 100), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.referral_signups (referred_user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE, code_id uuid REFERENCES public.referral_codes(id) ON DELETE SET NULL, code text NOT NULL, referrer_user_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.referral_commissions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), referrer_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, referred_user_id uuid, purchase_id uuid NOT NULL UNIQUE, amount_minor int NOT NULL, currency text NOT NULL, commission_pct numeric NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','cancelled')), created_at timestamptz NOT NULL DEFAULT now());

GRANT SELECT ON public.referral_settings TO authenticated; GRANT ALL ON public.referral_settings TO service_role;
GRANT SELECT ON public.referral_codes TO authenticated; GRANT ALL ON public.referral_codes TO service_role;
GRANT SELECT ON public.affiliate_commission_overrides TO authenticated; GRANT ALL ON public.affiliate_commission_overrides TO service_role;
GRANT SELECT ON public.referral_signups TO authenticated; GRANT ALL ON public.referral_signups TO service_role;
GRANT SELECT ON public.referral_commissions TO authenticated; GRANT ALL ON public.referral_commissions TO service_role;
ALTER TABLE public.referral_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_commission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_commissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read settings" ON public.referral_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "own or admin codes" ON public.referral_codes FOR SELECT TO authenticated USING (owner_user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "own or admin override" ON public.affiliate_commission_overrides FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "own or admin signups" ON public.referral_signups FOR SELECT TO authenticated USING (referred_user_id = auth.uid() OR referrer_user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "own or admin commissions" ON public.referral_commissions FOR SELECT TO authenticated USING (referrer_user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

CREATE FUNCTION public.create_my_referral_code(_code text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c text := upper(trim(_code));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF c !~ '^[A-Z0-9]{4,20}$' THEN RAISE EXCEPTION 'Use 4-20 letters or numbers'; END IF;
  IF EXISTS (SELECT 1 FROM referral_codes WHERE code = c AND owner_user_id IS DISTINCT FROM auth.uid()) THEN RAISE EXCEPTION 'This code is already taken'; END IF;
  IF EXISTS (SELECT 1 FROM referral_codes WHERE owner_user_id = auth.uid() AND created_by = auth.uid()) THEN
    UPDATE referral_codes SET code = c WHERE owner_user_id = auth.uid() AND created_by = auth.uid();
  ELSE
    INSERT INTO referral_codes (code, owner_user_id, created_by) VALUES (c, auth.uid(), auth.uid());
  END IF;
  RETURN c;
END $$;

CREATE FUNCTION public.apply_referral_code(_code text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r referral_codes; uses int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT (SELECT enabled FROM referral_settings WHERE id = 1) THEN RAISE EXCEPTION 'Referral program is paused'; END IF;
  IF EXISTS (SELECT 1 FROM referral_signups WHERE referred_user_id = auth.uid()) THEN RAISE EXCEPTION 'You already used a code'; END IF;
  SELECT * INTO r FROM referral_codes WHERE code = upper(trim(_code));
  IF r.id IS NULL OR NOT r.is_active OR (r.starts_at IS NOT NULL AND r.starts_at > now()) OR (r.ends_at IS NOT NULL AND r.ends_at < now()) THEN RAISE EXCEPTION 'Code is not valid'; END IF;
  IF r.owner_user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot use your own code'; END IF;
  SELECT count(*) INTO uses FROM referral_signups WHERE code_id = r.id;
  IF r.max_uses IS NOT NULL AND uses >= r.max_uses THEN RAISE EXCEPTION 'Code usage limit reached'; END IF;
  INSERT INTO referral_signups (referred_user_id, code_id, code, referrer_user_id) VALUES (auth.uid(), r.id, r.code, r.owner_user_id);
  RETURN r.code;
END $$;

CREATE FUNCTION public.admin_referral(_action text, _payload jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c text;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _action = 'settings' THEN
    UPDATE referral_settings SET enabled = (_payload->>'enabled')::boolean, default_commission_pct = (_payload->>'default_commission_pct')::numeric, referee_discount_pct = (_payload->>'referee_discount_pct')::numeric, updated_at = now() WHERE id = 1;
  ELSIF _action = 'save_code' THEN
    c := upper(trim(_payload->>'code'));
    IF c !~ '^[A-Z0-9]{4,20}$' THEN RAISE EXCEPTION 'Use 4-20 letters or numbers'; END IF;
    IF _payload->>'id' IS NULL THEN
      INSERT INTO referral_codes (code, owner_user_id, kind, title, discount_pct, commission_pct, starts_at, ends_at, max_uses, is_active, created_by)
      VALUES (c, nullif(_payload->>'owner_user_id','')::uuid, coalesce(_payload->>'kind','referral'), coalesce(_payload->>'title',''), nullif(_payload->>'discount_pct','')::numeric, nullif(_payload->>'commission_pct','')::numeric, nullif(_payload->>'starts_at','')::timestamptz, nullif(_payload->>'ends_at','')::timestamptz, nullif(_payload->>'max_uses','')::int, coalesce((_payload->>'is_active')::boolean, true), auth.uid());
    ELSE
      UPDATE referral_codes SET code = c, kind = coalesce(_payload->>'kind', kind), title = coalesce(_payload->>'title',''), discount_pct = nullif(_payload->>'discount_pct','')::numeric, commission_pct = nullif(_payload->>'commission_pct','')::numeric, starts_at = nullif(_payload->>'starts_at','')::timestamptz, ends_at = nullif(_payload->>'ends_at','')::timestamptz, max_uses = nullif(_payload->>'max_uses','')::int, is_active = coalesce((_payload->>'is_active')::boolean, is_active) WHERE id = (_payload->>'id')::uuid;
    END IF;
  ELSIF _action = 'delete_code' THEN
    DELETE FROM referral_codes WHERE id = (_payload->>'id')::uuid;
  ELSIF _action = 'set_override' THEN
    IF nullif(_payload->>'commission_pct','') IS NULL THEN DELETE FROM affiliate_commission_overrides WHERE user_id = (_payload->>'user_id')::uuid;
    ELSE INSERT INTO affiliate_commission_overrides (user_id, commission_pct) VALUES ((_payload->>'user_id')::uuid, (_payload->>'commission_pct')::numeric) ON CONFLICT (user_id) DO UPDATE SET commission_pct = excluded.commission_pct, updated_at = now(); END IF;
  ELSIF _action = 'commission_status' THEN
    UPDATE referral_commissions SET status = _payload->>'status' WHERE id = (_payload->>'id')::uuid;
  ELSE RAISE EXCEPTION 'Unknown action'; END IF;
  INSERT INTO admin_activity (actor_id, action, resource, record_id, reason) VALUES (auth.uid(), _action, 'referrals', coalesce(_payload->>'id', _payload->>'user_id', c), 'Referral program change');
END $$;

CREATE FUNCTION public.referral_commission_on_purchase() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s referral_signups; pct numeric;
BEGIN
  IF NEW.user_id IS NULL OR NEW.status NOT IN ('paid','succeeded','completed') THEN RETURN NEW; END IF;
  SELECT * INTO s FROM referral_signups WHERE referred_user_id = NEW.user_id;
  IF s.referrer_user_id IS NULL THEN RETURN NEW; END IF;
  SELECT coalesce((SELECT commission_pct FROM affiliate_commission_overrides WHERE user_id = s.referrer_user_id), (SELECT commission_pct FROM referral_codes WHERE id = s.code_id), (SELECT default_commission_pct FROM referral_settings WHERE id = 1)) INTO pct;
  INSERT INTO referral_commissions (referrer_user_id, referred_user_id, purchase_id, amount_minor, currency, commission_pct)
  VALUES (s.referrer_user_id, NEW.user_id, NEW.id, round(NEW.amount_minor * pct / 100), NEW.currency, pct) ON CONFLICT (purchase_id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER referral_commission_after_purchase AFTER INSERT OR UPDATE OF status ON public.purchase_history FOR EACH ROW EXECUTE FUNCTION public.referral_commission_on_purchase();
REVOKE EXECUTE ON FUNCTION public.referral_commission_on_purchase() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_my_referral_code(text), public.apply_referral_code(text), public.admin_referral(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_my_referral_code(text), public.apply_referral_code(text), public.admin_referral(text, jsonb) TO authenticated;
DROP POLICY IF EXISTS "read settings" ON public.referral_settings;
CREATE POLICY "admins read settings" ON public.referral_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE OR REPLACE FUNCTION public.get_referral_program()
RETURNS TABLE(enabled boolean, default_commission_pct numeric, referee_discount_pct numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT enabled, default_commission_pct, referee_discount_pct FROM public.referral_settings WHERE id = 1 AND auth.uid() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.get_referral_program() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_program() TO authenticated;
DROP POLICY IF EXISTS "Restaurant settings managers can upload receipt images" ON storage.objects;
CREATE POLICY "Restaurant settings managers can upload receipt images"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'menu-product-images'
  AND (storage.foldername(name))[1] IS NOT NULL
  AND (storage.foldername(name))[2] = 'receipt'
  AND private.has_restaurant_permission((storage.foldername(name))[1]::uuid, 'settings.update')
);
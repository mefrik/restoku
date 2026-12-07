DROP POLICY IF EXISTS "Restaurant menu managers can upload product images" ON storage.objects;
CREATE POLICY "Restaurant menu managers can upload product images"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'menu-product-images'
  AND (storage.foldername(name))[1] IS NOT NULL
  AND (
    private.has_restaurant_permission((storage.foldername(name))[1]::uuid, 'menu.create')
    OR private.has_restaurant_permission((storage.foldername(name))[1]::uuid, 'menu.update')
  )
);

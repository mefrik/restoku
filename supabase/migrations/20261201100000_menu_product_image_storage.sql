INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'menu-product-images',
  'menu-product-images',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Restaurant menu managers can upload product images" ON storage.objects;
CREATE POLICY "Restaurant menu managers can upload product images"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'menu-product-images'
  AND (storage.foldername(name))[1] IS NOT NULL
  AND private.has_restaurant_permission((storage.foldername(name))[1]::uuid, 'menu.create')
);

DROP POLICY IF EXISTS "Restaurant menu managers can update product images" ON storage.objects;
CREATE POLICY "Restaurant menu managers can update product images"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'menu-product-images'
  AND private.has_restaurant_permission((storage.foldername(name))[1]::uuid, 'menu.update')
)
WITH CHECK (
  bucket_id = 'menu-product-images'
  AND private.has_restaurant_permission((storage.foldername(name))[1]::uuid, 'menu.update')
);

DROP POLICY IF EXISTS "Restaurant menu managers can delete product images" ON storage.objects;
CREATE POLICY "Restaurant menu managers can delete product images"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'menu-product-images'
  AND private.has_restaurant_permission((storage.foldername(name))[1]::uuid, 'menu.update')
);

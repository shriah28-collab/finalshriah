-- Upload size cap (25 MB) on photo/attachment buckets that had none. Backup and vault buckets are left alone.
UPDATE storage.buckets SET file_size_limit = 26214400
WHERE id IN ('attachments','shop-product-images','pt-invoice-attachments','notification-attachments','salesman-gallery','shop-visits','shop-visits-v2')
  AND file_size_limit IS NULL;

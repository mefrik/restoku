import { useEffect, useState } from "react";
import { Box, Pagination } from "@mui/material";

/** Keep long record lists compact and pageable while retaining the existing row layout. */
export function useListPagination<T>(items: T[], rowsPerPage = 7) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(items.length / rowsPerPage));
  useEffect(() => { if (page >= pageCount) setPage(pageCount - 1); }, [page, pageCount]);
  const pageItems = items.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
  const controls = items.length > rowsPerPage ? <Box sx={{ display: "grid", placeItems: "center", py: 1.5 }}><Pagination count={pageCount} page={page + 1} onChange={(_, next) => setPage(next - 1)} siblingCount={3} boundaryCount={1} color="primary" /></Box> : null;
  return { pageItems, controls };
}

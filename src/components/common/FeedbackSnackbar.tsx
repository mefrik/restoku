import { Alert, Snackbar, type AlertColor } from "@mui/material";

type FeedbackSnackbarProps = {
  open: boolean;
  message?: string | null;
  severity?: AlertColor;
  onClose: () => void;
};

export default function FeedbackSnackbar({ open, message, severity = "success", onClose }: FeedbackSnackbarProps) {
  return <Snackbar open={open && Boolean(message)} autoHideDuration={4500} anchorOrigin={{ vertical: "top", horizontal: "center" }} onClose={onClose} sx={{ top: { xs: 8, sm: 12 } }}>
    <Alert variant="filled" severity={severity} onClose={onClose} sx={{ width: "100%", minWidth: { xs: "calc(100vw - 32px)", sm: 360 }, maxWidth: 560, boxShadow: 4 }}>{message}</Alert>
  </Snackbar>;
}

import { InputAdornment, TextField, type TextFieldProps } from "@mui/material";

type Props = Omit<TextFieldProps, "value" | "onChange" | "type"> & {
  value: string | number;
  onValueChange: (value: string) => void;
};

const digitsOnly = (value: string) => value.replace(/\D/g, "");
const formatRupiah = (value: string | number) => {
  const digits = digitsOnly(String(value ?? ""));
  return digits ? Number(digits).toLocaleString("id-ID") : "";
};

export default function CurrencyTextField({ value, onValueChange, slotProps, ...props }: Props) {
  return <TextField
    {...props}
    value={formatRupiah(value)}
    onChange={(event) => onValueChange(digitsOnly(event.target.value))}
    slotProps={{
      ...slotProps,
      input: {
        ...(slotProps?.input ?? {}),
        startAdornment: <InputAdornment position="start">Rp.</InputAdornment>,
      },
      htmlInput: { inputMode: "numeric", ...(slotProps?.htmlInput ?? {}) },
    }}
  />;
}

import type { MediaFolder } from "@/lib/types";

export default function FolderSelect({
  folders,
  id,
  name,
  value,
  defaultValue,
  onChange,
  disabled,
  className,
  includeAll = false,
  allLabel = "Alle billeder",
  rootLabel = "Uden mappe",
  getFolderLabel,
  ariaLabel,
}: {
  folders: MediaFolder[];
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  className?: string;
  includeAll?: boolean;
  allLabel?: string;
  rootLabel?: string;
  getFolderLabel?: (folder: MediaFolder) => string;
  ariaLabel?: string;
}) {
  const controlled = value !== undefined;
  return (
    <select
      id={id}
      name={name}
      {...(controlled ? { value } : { defaultValue })}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      disabled={disabled}
      className={className}
      aria-label={ariaLabel}
    >
      {includeAll ? <option value="all">{allLabel}</option> : null}
      <option value="">{rootLabel}</option>
      {folders.map((folder) => (
        <option key={folder.id} value={folder.id}>
          {getFolderLabel ? getFolderLabel(folder) : folder.name}
        </option>
      ))}
    </select>
  );
}

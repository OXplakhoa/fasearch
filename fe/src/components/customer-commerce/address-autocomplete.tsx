"use client";

import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { FieldMessage, RequiredMark, type useFieldErrors } from "@/components/ui/form-field";
import { useT } from "@/i18n/provider";
import { normalizeAddressSearch, selectAddressProvince, type AddressDraft, type AddressField } from "@/lib/vietnam-address/address";
import { loadWards, provinces, type AdministrativeUnit } from "@/lib/vietnam-address/units";
import "./address-fields.css";

type Validation = Pick<ReturnType<typeof useFieldErrors<AddressField>>, "props" | "errors">;
type SelectProps = {
  id: string;
  label: string;
  value: AdministrativeUnit | null;
  options: readonly AdministrativeUnit[];
  onSelect: (unit: AdministrativeUnit) => void;
  placeholder: string;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  inputProps: ComponentProps<"input">;
};

function AdministrativeSelect({
  id, label, value, options, onSelect, placeholder, disabled, loading, error, inputProps,
}: SelectProps) {
  const t = useT();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const activeOption = useRef<HTMLLIElement>(null);
  const search = normalizeAddressSearch(query ?? "");
  const matches = options.filter(({ name }) => {
    if (!search) return true;
    const normalizedName = normalizeAddressSearch(name);
    const shortName = normalizedName.replace(/^(thanh pho|tinh|phuong|xa|dac khu) /, "");
    const initials = shortName.split(" ").map((word) => word[0]).join("");
    return normalizedName.includes(search) || initials === search ||
      (normalizedName.startsWith("thanh pho ") && (search === `tp ${initials}` || search === `tp${initials}` || search === `tp ${shortName}`));
  });

  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function close() {
    setOpen(false);
    setQuery(null);
    setActive(-1);
  }

  function pick(unit: AdministrativeUnit) {
    onSelect(unit);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    const key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (matches.length) {
        setActive((previous) => {
          if (key === "ArrowDown") return (previous + 1) % matches.length;
          return previous <= 0 ? matches.length - 1 : previous - 1;
        });
      }
    } else if (key === "Enter" && open) {
      event.preventDefault();
      const option = matches[active] ?? (matches.length === 1 ? matches[0] : undefined);
      if (option) pick(option);
    } else if (key === "Escape" && open) {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className="address-field">
      <label htmlFor={id}>{label}{inputProps["aria-required"] ? <RequiredMark /> : null}</label>
      <div className="address-select">
        <input
          {...inputProps}
          id={id}
          className="checkout-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${listId}-${matches[active].code}` : undefined}
          disabled={disabled}
          value={query ?? value?.name ?? ""}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onFocus={(event) => { inputProps.onFocus?.(event); setOpen(true); event.currentTarget.select(); }}
          onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(-1); }}
          onKeyDown={onKeyDown}
          onBlur={(event) => { close(); inputProps.onBlur?.(event); }}
        />
        <span className="address-select-chevron" aria-hidden="true" />
        {open ? (
          <div className="address-options">
            <ul id={listId} role="listbox" aria-label={label} aria-busy={loading || undefined}>
              {matches.map((option, index) => (
                <li
                  key={option.code}
                  id={`${listId}-${option.code}`}
                  ref={active === index ? activeOption : undefined}
                  role="option"
                  aria-selected={active === index || (active < 0 && value?.code === option.code)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(option)}
                >{option.name}</li>
              ))}
            </ul>
            {matches.length === 0 ? (
              <p className="address-options-status" role="status">{loading ? t("Đang tải…") : t("Không có kết quả")}</p>
            ) : null}
          </div>
        ) : null}
      </div>
      <FieldMessage id={`${id}-msg`} error={error} />
    </div>
  );
}

type WardProps = {
  provinceCode: string;
  selectProps: Omit<SelectProps, "options" | "loading">;
};

function WardSelect({ provinceCode, selectProps }: WardProps) {
  const t = useT();
  const [wards, setWards] = useState<readonly AdministrativeUnit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    loadWards(provinceCode).then(
      (options) => { if (live) setWards(options); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [attempt, provinceCode]);

  return (
    <div className="address-ward">
      <AdministrativeSelect {...selectProps} options={wards ?? []} loading={wards === null && !failed}
        disabled={!provinceCode || failed} />
      {failed ? (
        <div className="address-load-error">
          <p role="alert">{t("Không tải được danh sách phường/xã.")}</p>
          <button type="button" onClick={() => { setFailed(false); setAttempt((count) => count + 1); }}>{t("Thử lại")}</button>
        </div>
      ) : null}
    </div>
  );
}

export function AddressFields({ id, value, onChange, validation, required = true }: {
  id: string;
  value: AddressDraft;
  onChange: (address: AddressDraft) => void;
  validation: Validation;
  required?: boolean;
}) {
  const t = useT();
  const provinceId = `${id}-province`;
  const wardId = `${id}-ward`;
  const streetId = `${id}-street`;

  return (
    <div className="address-fields">
      <div className="address-administrative">
        <AdministrativeSelect
          id={provinceId}
          label={t("Tỉnh/Thành phố")}
          placeholder={t("Chọn tỉnh/thành phố")}
          value={value.province}
          options={provinces}
          error={validation.errors.province}
          inputProps={validation.props("province", { required, messageId: `${provinceId}-msg` })}
          onSelect={(province) => {
            const next = selectAddressProvince(value, province);
            if (next !== value) onChange(next);
          }}
        />
        <WardSelect key={value.province?.code} provinceCode={value.province?.code ?? ""} selectProps={{
          id: wardId,
          label: t("Phường/Xã"),
          placeholder: t("Chọn phường/xã"),
          value: value.ward,
          error: validation.errors.ward,
          inputProps: validation.props("ward", { required, messageId: `${wardId}-msg` }),
          onSelect: (ward) => { if (value.ward?.code !== ward.code) onChange({ ...value, ward }); },
        }} />
      </div>
      <div className="address-field">
        <label htmlFor={streetId}>{t("Số nhà, tên đường")}{required ? <RequiredMark /> : null}</label>
        <input
          id={streetId}
          className="checkout-input"
          value={value.street}
          onChange={(event) => onChange({ ...value, street: event.target.value })}
          autoComplete="address-line1"
          required={required}
          minLength={5}
          maxLength={255}
          {...validation.props("street", { required, messageId: `${streetId}-msg` })}
        />
        <FieldMessage id={`${streetId}-msg`} error={validation.errors.street} />
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface SelectSheetProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  title?: string;
  placeholder?: string;
  disabled?: boolean;
  triggerClassName?: string;
  ariaLabel?: string;
}

export function SelectSheet({
  value,
  onChange,
  options,
  title = 'Select',
  placeholder = 'Select...',
  disabled = false,
  triggerClassName = '',
  ariaLabel,
}: SelectSheetProps) {
  const [open, setOpen] = useState(false);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => setOpen(true)}
        className={`inline-flex items-center justify-between gap-2 text-left transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${triggerClassName}`}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-stone-200 max-h-[75vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-100">
                <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 hover:bg-stone-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-2 space-y-0.5">
                {options.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left text-sm transition cursor-pointer ${
                        isSelected
                          ? 'bg-stone-900 text-stone-50 font-medium'
                          : 'text-stone-800 hover:bg-stone-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate">{opt.label}</p>
                        {opt.hint && (
                          <p
                            className={`text-[11px] truncate ${
                              isSelected ? 'text-stone-300' : 'text-stone-400'
                            }`}
                          >
                            {opt.hint}
                          </p>
                        )}
                      </div>
                      {isSelected && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

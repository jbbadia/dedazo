import { useEffect, useRef, useState, type ReactNode } from 'react';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="modal-body">
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">✕</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Botón que pide confirmación antes de actuar. */
export function ConfirmButton(props: {
  className?: string;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  children: ReactNode;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={props.className} aria-label={props.label} onClick={() => setOpen(true)}>
        {props.children}
      </button>
      {open && (
        <Modal title={props.title} onClose={() => setOpen(false)}>
          <p className="muted">{props.message}</p>
          <div className="row end">
            <button className="btn ghost" onClick={() => setOpen(false)}>Cancelar</button>
            <button
              className="btn danger"
              onClick={() => {
                setOpen(false);
                props.onConfirm();
              }}
            >
              {props.confirmLabel}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

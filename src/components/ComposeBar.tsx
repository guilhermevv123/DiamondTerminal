import { useEffect, useRef, useState } from "react";

interface Props {
  targetLabel: string | null; // e.g. "terminal 6"
  onSend: (text: string) => boolean; // returns true if delivered
  onClose: () => void;
}

/**
 * A normal textarea where macOS dictation works reliably (unlike typing
 * straight into the terminal). Enter sends the text to the focused terminal;
 * Shift+Enter inserts a line break. Focus stays here for continuous dictation.
 */
export default function ComposeBar({ targetLabel, onSend, onClose }: Props) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const send = () => {
    const value = text.trim();
    if (!value) return;
    if (onSend(value)) {
      setText("");
      ref.current?.focus();
    }
  };

  return (
    <div className="compose">
      <div className="compose__label">
        ✏️ {targetLabel ? `Enviando para ${targetLabel}` : "Selecione um terminal"}
      </div>
      <textarea
        ref={ref}
        className="compose__input"
        value={text}
        placeholder="Escreva ou dite aqui… Enter envia · Shift+Enter quebra linha"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          } else if (e.key === "Escape") {
            onClose();
          }
        }}
      />
      <button className="compose__send" onClick={send} title="Enviar (Enter)">
        Enviar ↵
      </button>
      <button className="compose__close" onClick={onClose} title="Fechar">
        ✕
      </button>
    </div>
  );
}

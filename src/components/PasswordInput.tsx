import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Campo de contraseña con un ojo para ver lo que se está escribiendo.
 * Pulsar el ojo no quita el foco del campo, así se puede seguir escribiendo.
 */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const { t } = useTranslation('components');
  const [visible, setVisible] = useState(false);
  const label = visible ? t(($) => $.password.hide) : t(($) => $.password.show);
  return (
    <div className="password-input">
      <input {...props} type={visible ? 'text' : 'password'} spellCheck={false} autoCapitalize="off" autoCorrect="off" />
      <button
        type="button"
        className="password-toggle"
        aria-label={label}
        aria-pressed={visible}
        title={label}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

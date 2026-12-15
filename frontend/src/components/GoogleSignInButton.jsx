import { useEffect, useRef, useState } from 'react';
import { googleEnabled, loadGoogleIdentity, setCredentialHandler } from '../utils/googleIdentity';

const MIN_WIDTH = 200; // межі ширини кнопки GIS
const MAX_WIDTH = 400;

/**
 * Кнопка Google Identity Services. Сама кнопка — iframe Google, клік у ній не доходить до React,
 * а відповідь приходить у спільний callback GIS. Тому на сторінці одночасно має бути не більше
 * однієї такої кнопки: змонтована кнопка стає активним отримувачем ID-токена.
 *
 * @param onCredential  (credential: string) => void — ID-токен Google після вибору акаунта
 * @param text          'signin_with' | 'continue_with' | 'signup_with'
 */
export default function GoogleSignInButton({ onCredential, text = 'signin_with' }) {
  const containerRef = useRef(null);
  const handlerRef = useRef(onCredential);
  const [failed, setFailed] = useState(false);

  // Завжди викликаємо найсвіжіший onCredential, не перемальовуючи кнопку Google.
  useEffect(() => {
    handlerRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!googleEnabled()) return undefined;
    let cancelled = false;
    const release = setCredentialHandler((credential) => handlerRef.current?.(credential));
    loadGoogleIdentity()
      .then((id) => {
        const container = containerRef.current;
        if (cancelled || !container) return;
        const width = Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, container.clientWidth || MAX_WIDTH)));
        container.replaceChildren();
        id.renderButton(container, {
          type: 'standard', theme: 'outline', size: 'large', text, width, locale: 'uk',
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      release();
    };
  }, [text]);

  if (!googleEnabled()) return null;
  if (failed) return <p className="hint-text google-signin__error">Вхід через Google зараз недоступний.</p>;
  return <div ref={containerRef} className="google-signin" />;
}

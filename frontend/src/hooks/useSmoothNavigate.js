import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const LEAVE_MS = 260;

/**
 * Перехід на іншу сторінку з плавним «виходом» поточної через GPU-композитні opacity/transform:
 * контент зсувається вгору й гасне, потім відкривається нова сторінка (її поява анімується в App.jsx).
 * Без анімації, якщо користувач просить менше руху.
 */
export function useSmoothNavigate() {
  const navigate = useNavigate();
  const timer = useRef(0);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    document.body.classList.remove('is-leaving');
  }, []);

  return useCallback((to) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      navigate(to);
      return;
    }
    window.clearTimeout(timer.current);
    document.body.classList.add('is-leaving');
    timer.current = window.setTimeout(() => {
      navigate(to);
      // знімаємо клас після того, як React змонтує нову сторінку
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => document.body.classList.remove('is-leaving')));
    }, LEAVE_MS);
  }, [navigate]);
}

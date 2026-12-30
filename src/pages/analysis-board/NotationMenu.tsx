import { createPortal } from 'react-dom';
import type { Dispatch, SetStateAction } from 'react';
import { NOTATION_SYMBOLS, toggleAnnotation, type AnnotationMap } from '../../lib/annotations';
import type { NotationMenuState } from './types';

export interface NotationMenuProps {
  menu: NotationMenuState;
  annotations: AnnotationMap;
  annotationsHidden: boolean;
  setAnnotations: Dispatch<SetStateAction<AnnotationMap>>;
  setAnnotationsHidden: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
}

export function NotationMenu({ menu, annotations, annotationsHidden, setAnnotations, setAnnotationsHidden, onClose }: NotationMenuProps) {
  return createPortal(
    <div
      className="notation-menu"
      style={{ left: menu.x, top: menu.y }}
      role="dialog"
      aria-label={`Annotation symbols for ${menu.label}`}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="notation-menu-title">
        Annotate <strong>{menu.label}</strong>
      </div>
      <div className="notation-menu-grid" role="group" aria-label="Annotation symbols">
        {NOTATION_SYMBOLS.map((item) => {
          const active = annotations[menu.ply] === item.symbol;
          return (
            <button
              key={item.symbol}
              type="button"
              className={`notation-symbol ${active ? 'is-active' : ''}`}
              style={{ color: item.color }}
              title={item.label}
              aria-label={item.label}
              aria-pressed={active}
              onClick={() => {
                setAnnotations((prev) => toggleAnnotation(prev, menu.ply, item.symbol));
                onClose();
              }}
            >
              {item.symbol}
            </button>
          );
        })}
      </div>
      <div className="notation-menu-sep" />
      <button
        type="button"
        className="notation-menu-action"
        disabled={!annotations[menu.ply]}
        onClick={() => {
          setAnnotations((prev) => {
            const next = { ...prev };
            delete next[menu.ply];
            return next;
          });
          onClose();
        }}
      >
        Remove symbol from this move
      </button>
      <button
        type="button"
        className="notation-menu-action"
        onClick={() => {
          setAnnotationsHidden((v) => !v);
          onClose();
        }}
      >
        {annotationsHidden ? 'Show all annotations' : 'Hide all annotations'}
      </button>
      <button
        type="button"
        className="notation-menu-action"
        disabled={Object.keys(annotations).length === 0}
        onClick={() => {
          setAnnotations({});
          setAnnotationsHidden(false);
          onClose();
        }}
      >
        Clear all annotations
      </button>
    </div>,
    document.body,
  );
}

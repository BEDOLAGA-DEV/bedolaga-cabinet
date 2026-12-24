// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { changesElements, rescanDelay } from './surfaceTracker';

const nodes = (...items: Node[]) => {
  const box = document.createDocumentFragment();
  box.append(...items);
  return box.childNodes;
};
const none = nodes();

describe('поиск поверхностей', () => {
  it('смена одного текста — не повод искать заново', () => {
    const text = {
      addedNodes: nodes(document.createTextNode('2')),
      removedNodes: nodes(document.createTextNode('1')),
    };
    expect(changesElements([text, text])).toBe(false);
    expect(changesElements([])).toBe(false);
  });

  it('новый или удалённый элемент — повод', () => {
    const row = () => nodes(document.createElement('tr'));
    expect(changesElements([{ addedNodes: row(), removedNodes: none }])).toBe(true);
    expect(changesElements([{ addedNodes: none, removedNodes: row() }])).toBe(true);
  });

  it('чем дороже поиск, тем он реже, но не реже раза в пять секунд', () => {
    expect(rescanDelay(0)).toBe(200);
    expect(rescanDelay(20)).toBe(660);
    expect(rescanDelay(1000)).toBe(5000);
  });
});

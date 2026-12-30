import { Group } from 'lucide-react';
import { type SearchResult, MAX_SEARCH_RESULTS } from '../../store/workspaceSearch';
import { CARD_OBJECT, ObjectIcon } from '../ObjectIcon';

export interface RenderOtherResultsOptions {
    otherResults: SearchResult[];
    openSearchResult: (result: SearchResult) => void;
}

export function renderOtherResults({ otherResults, openSearchResult }: RenderOtherResultsOptions) {
    return (
        <section className="mt-3 border-t border-sidebar-border pt-3" aria-label="其他项目的搜索结果">
          <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">
            其他项目{otherResults.length === MAX_SEARCH_RESULTS ? `（前 ${MAX_SEARCH_RESULTS} 条）` : ''}
          </h2>
          {otherResults.map(result => {
            return (
              <button
                key={result.key}
                type="button"
                onClick={() => openSearchResult(result)}
                className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent"
              >
                <span className="mt-0.5 flex w-5 shrink-0 justify-center">{result.kind === 'frame' ? <Group size={16} /> : <ObjectIcon kind={result.kind === 'board' ? 'folder' : CARD_OBJECT[result.item!.type] ?? 'note'} />}</span>
                <span className="min-w-0">
                  <span className="block truncate text-list text-sidebar-foreground">{result.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{result.path}</span>
                </span>
              </button>
            );
          })}
        </section>
    );
}

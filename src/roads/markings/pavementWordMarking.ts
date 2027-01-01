import { PAVEMENT_WORD_TEMPLATES } from '#/roads/markings/pavementMarkingCatalog';
import { placePavementWords } from '#/roads/markings/pavementWordGeometry';
import type { PavementWordRenderPlacement } from '#/roads/markings/pavementWordPlacement';
import type { PavementSymbolRoadMarking } from '#/roads/markings/roadMarkings';

/** Describes one painted word message. */
export function createPavementWordMarking({
    id,
    layout,
    pose,
    templateId,
}: PavementWordRenderPlacement): PavementSymbolRoadMarking {
    return {
        color: 'white',
        id,
        kind: 'pavement-symbol',
        parent: { id, type: 'section' },
        polygons: placePavementWords(layout, pose),
        role: 'pavement-message',
        symbol: {
            type: 'word-message',
            words: PAVEMENT_WORD_TEMPLATES[templateId].wordsInTravelOrder,
        },
    };
}

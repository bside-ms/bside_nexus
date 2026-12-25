import { notFound } from 'next/navigation';
import getUserSession from '@/lib/auth/getUserSession';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import type { RequestCategory } from '@/lib/request/constants';
import { REQUEST_CATEGORIES } from '@/lib/request/constants';
import { isCategoryHandler } from '@/lib/request/handlers';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

export interface RequestViewer {
    id: string;
    username: string;
    roles: Array<string>;
    isSystemAdmin: boolean;
    handlerCategories: Array<RequestCategory>;
}

// Pages render in parallel to the layout, so every page checks the session itself.
export const requireRequestViewer = async (): Promise<RequestViewer> => {
    const session = await getUserSession();
    if (session === null || !isNotEmptyString(session.id)) {
        notFound();
    }
    const viewer = { id: session.id, username: session.username, roles: session.roles ?? [] };
    return {
        ...viewer,
        isSystemAdmin: isGlobalAdmin(session.id),
        handlerCategories: REQUEST_CATEGORIES.filter((category) => isCategoryHandler(viewer, category)),
    };
};

import { listKeyTypeOptions } from '@/lib/request/context';
import { listRequestTypes } from '@/lib/request/types';
import type { RequestType } from '@/lib/request/types/shared';
import { TRANSPONDER_REASON_LABELS, TRANSPONDER_REASONS } from '@/lib/request/types/transponderRequest';

export interface RuleFieldOptions {
    requestType: RequestType;
    typeLabel: string;
    field: string;
    fieldLabel: string;
    options: Array<{ value: string; label: string }>;
}

// The values that approval rules can match, per request type and field.
export const listRuleFieldOptions = async (): Promise<Array<RuleFieldOptions>> => {
    const keyTypes = await listKeyTypeOptions();
    const reasons = TRANSPONDER_REASONS.map((reason) => ({ value: reason, label: TRANSPONDER_REASON_LABELS[reason] }));
    return listRequestTypes().flatMap((definition) =>
        definition.ruleFields.map((ruleField) => ({
            requestType: definition.type,
            typeLabel: definition.label,
            field: ruleField.field,
            fieldLabel: ruleField.label,
            options: ruleField.field === 'keyTypeId' ? keyTypes.map((keyType) => ({ value: keyType.id, label: keyType.label })) : reasons,
        })),
    );
};

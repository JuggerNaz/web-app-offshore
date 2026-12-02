import { createClient } from '@/utils/supabase/server';
import { NextResponse } from 'next/server';
import { withTenant } from '@/utils/tenant-auth';

/**
 * PATCH /api/defect-criteria/rules/[id]
 * Update a defect criteria rule
 */
export const PATCH = withTenant(async (request, { companyId, params }) => {
    try {
        const supabase = await createClient();
        const { id } = await params;
        const numId = Number(id);
        if (isNaN(numId)) {
            return NextResponse.json({ error: 'Invalid rule ID' }, { status: 400 });
        }
        const body = await request.json();

        const {
            structureGroup,
            fieldName,
            priorityId,
            defectCodeId,
            defectTypeId,
            jobpackType,
            elevationMin,
            elevationMax,
            nominalThickness,
            thresholdValue,
            thresholdText,
            thresholdOperator,
            customParameters,
            autoFlag,
            alertMessage,
            evaluationPriority,
            findings,
        } = body;

        // Map camelCase to snake_case for DB
        const updateData: any = {
            structure_group: structureGroup,
            field_name: fieldName,
            priority_id: priorityId,
            defect_code_id: defectCodeId,
            defect_type_id: defectTypeId,
            jobpack_type: jobpackType,
            elevation_min: elevationMin,
            elevation_max: elevationMax,
            nominal_thickness: nominalThickness,
            threshold_value: thresholdValue,
            threshold_text: thresholdText,
            threshold_operator: thresholdOperator,
            custom_parameters: customParameters,
            auto_flag: autoFlag,
            alert_message: alertMessage,
            evaluation_priority: evaluationPriority,
            findings: findings,
        };

        // Remove undefined keys so we don't overwrite with null unless intended
        Object.keys(updateData).forEach(
            (key) => updateData[key] === undefined && delete updateData[key]
        );

        let { data, error } = await (supabase as any)
            .from('defect_criteria_rules')
            .update(updateData)
            .eq('id', numId)
            .eq('company_id', companyId)
            .select()
            .single();

        // If DB has check constraint preventing 'LIKE', gracefully fallback to null operator with operator metadata
        if (error && error.code === '23514' && updateData.threshold_operator === 'LIKE') {
            updateData.threshold_operator = null;
            updateData.custom_parameters = { ...(updateData.custom_parameters || {}), operator: 'LIKE' };
            const retry = await (supabase as any)
                .from('defect_criteria_rules')
                .update(updateData)
                .eq('id', numId)
                .eq('company_id', companyId)
                .select()
                .single();
            data = retry.data;
            error = retry.error;
        }

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json(data);
    } catch (error) {
        return NextResponse.json(
            { error: 'Failed to update rule' },
            { status: 500 }
        );
    }
});

/**
 * DELETE /api/defect-criteria/rules/[id]
 * Delete a defect criteria rule
 */
export const DELETE = withTenant(async (request, { companyId, params }) => {
    try {
        const supabase = await createClient();
        const { id } = await params;
        const numId = Number(id);
        if (isNaN(numId)) {
            return NextResponse.json({ error: 'Invalid rule ID' }, { status: 400 });
        }

        const { error } = await (supabase as any)
            .from('defect_criteria_rules')
            .delete()
            .eq('id', numId)
            .eq('company_id', companyId);

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json(
            { error: 'Failed to delete rule' },
            { status: 500 }
        );
    }
});

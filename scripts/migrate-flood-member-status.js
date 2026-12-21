const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const envPath = path.resolve(__dirname, '../.env.local');
const envs = {};
try {
    const envContent = fs.readFileSync(envPath, 'utf8');
    envContent.split('\n').forEach(line => {
        const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
        if (match) {
            const key = match[1];
            let value = match[2] ? match[2].trim() : '';
            if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
            if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
            envs[key] = value;
        }
    });
} catch (e) {
    console.error("Could not read .env.local file", e);
}

const supabaseUrl = envs['NEXT_PUBLIC_SUPABASE_URL'] || process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = envs['SUPABASE_SERVICE_ROLE_KEY'] || envs['NEXT_PUBLIC_SUPABASE_ANON_KEY'] || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE URL or KEY in .env.local");
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);
const applyChanges = process.argv.includes('--apply');

function isTrueOrYes(val) {
    if (val === true || val === 1) return true;
    if (val === false || val === 0 || val === null || val === undefined) return false;
    const s = String(val).trim().toLowerCase();
    return s === 'true' || s === 'yes' || s === 'y' || s === '1';
}

function isFalseOrNo(val) {
    if (val === false || val === 0) return true;
    if (val === true || val === 1 || val === null || val === undefined) return false;
    const s = String(val).trim().toLowerCase();
    return s === 'false' || s === 'no' || s === 'n' || s === '0';
}

async function run() {
    console.log(`Mode: ${applyChanges ? 'APPLY' : 'DRY-RUN'}`);

    const { data: floodTypes, error: typeErr } = await supabase
        .from('inspection_type')
        .select('id, code, name')
        .ilike('code', 'FLOOD');

    if (typeErr) throw typeErr;
    console.log('Matching inspection_type rows:', floodTypes);

    if (!floodTypes || floodTypes.length === 0) {
        console.log('No FLOOD inspection_type found.');
        return;
    }

    const typeIds = floodTypes.map(t => t.id);

    // Fetch all insp_records for FLOOD (paginated)
    let allRecords = [];
    let from = 0;
    const pageSize = 1000;
    while (true) {
        const { data, error } = await supabase
            .from('insp_records')
            .select('insp_id, inspection_type_id, inspection_data')
            .in('inspection_type_id', typeIds)
            .order('insp_id', { ascending: true })
            .range(from, from + pageSize - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        allRecords = allRecords.concat(data);
        if (data.length < pageSize) break;
        from += pageSize;
    }

    console.log(`Total FLOOD insp_records found: ${allRecords.length}`);

    let willUpdate = 0;
    let alreadySet = 0;
    let noLegacyFields = 0;
    let updatedCount = 0;
    let errorCount = 0;
    const statusCounts = { Flooded: 0, Grouted: 0, Dry: 0, Unresolved: 0 };

    for (const rec of allRecords) {
        const data = rec.inspection_data ? { ...rec.inspection_data } : {};
        const hasFloodedKey = data.flooded !== undefined || data.FLOODED !== undefined || data.is_flooded !== undefined;
        const hasGroutKey = data.grout !== undefined || data.GROUT !== undefined || data.grouted !== undefined || data.GROUTED !== undefined;

        if (!hasFloodedKey && !hasGroutKey) {
            if (data.member_status) alreadySet++;
            else noLegacyFields++;
            continue;
        }

        const floodedRaw = data.flooded ?? data.FLOODED ?? data.is_flooded;
        const groutedRaw = data.grouted ?? data.GROUTED ?? data.grout ?? data.GROUT;

        let newStatus = data.member_status ? String(data.member_status).trim() : '';
        if (!newStatus) {
            if (isTrueOrYes(floodedRaw)) {
                newStatus = 'Flooded';
            } else if (isTrueOrYes(groutedRaw)) {
                newStatus = 'Grouted';
            } else if (isFalseOrNo(floodedRaw) && isFalseOrNo(groutedRaw)) {
                newStatus = 'Dry';
            } else if (isFalseOrNo(floodedRaw) && groutedRaw === undefined) {
                newStatus = 'Dry';
            } else if (floodedRaw === undefined && isFalseOrNo(groutedRaw)) {
                newStatus = 'Dry';
            }
        }

        if (newStatus) {
            statusCounts[newStatus] = (statusCounts[newStatus] || 0) + 1;
        } else {
            statusCounts.Unresolved++;
        }

        if (willUpdate < 10) {
            console.log(`Sample #${rec.insp_id}: flooded=${JSON.stringify(floodedRaw)}, grout=${JSON.stringify(groutedRaw)}, existing member_status=${JSON.stringify(data.member_status)} => member_status=${JSON.stringify(newStatus)}`);
        }

        if (newStatus) {
            data.member_status = newStatus;
        }
        delete data.flooded;
        delete data.FLOODED;
        delete data.is_flooded;
        delete data.grout;
        delete data.GROUT;
        delete data.grouted;
        delete data.GROUTED;

        willUpdate++;

        if (applyChanges) {
            const { error: updErr } = await supabase
                .from('insp_records')
                .update({ inspection_data: data })
                .eq('insp_id', rec.insp_id);
            if (updErr) {
                console.error(`Failed updating record ${rec.insp_id}:`, updErr.message);
                errorCount++;
            } else {
                updatedCount++;
            }
        }
    }

    console.log('Summary:', {
        total: allRecords.length,
        willUpdate,
        alreadySet,
        noLegacyFields,
        statusCounts,
        updatedCount,
        errorCount
    });
}

run().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
});

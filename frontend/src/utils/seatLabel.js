export function seatLabel(row,vi) {
    return (vi?'Người ':'Guest ')+row.seat+(row.name?' · '+row.name:'');
}

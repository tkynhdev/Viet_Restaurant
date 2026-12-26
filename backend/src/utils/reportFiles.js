const fmt=n=>n.toLocaleString('vi-VN',{maximumFractionDigits:1});
const date=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
function revenue(r){
    return {
        title:'Báo cáo bán hàng',period:r.startDate+' — '+r.endDate,
        note:'Thực thu '+fmt(r.totalRevenue)+' ₫   •   '+r.totalOrders+' đơn thu đủ   •   '+r.demoOrders+' đơn mẫu',
        headers:['Bắt đầu kỳ (giờ VN)','Doanh thu (VND)'],widths:[330,180],
        rows:r.trend.map(p=>[date.format(p.start),p.revenue]),
        footer:'Số đơn dùng ngày tạo để ước tính thời điểm thu: '+r.estimatedOrders
    };
}
function dishes(rows,days){
    return {
        title:'Hiệu quả món ăn',period:days+' ngày đến '+date.format(new Date()),
        note:'Doanh thu và lãi chỉ tính phần có giá vốn. Đơn vị VND.',
        headers:['Tên món','Đã bán','Có vốn','Doanh thu','Giá vốn','Lãi gộp','Biên %'],widths:[170,48,46,76,62,65,43],
        rows:rows.map(r=>[r.name,r.sold,r.tracked,...(r.tracked?[r.revenue,Math.round(r.cost),Math.round(r.revenue-r.cost),r.revenue?Math.round(1000*(r.revenue-r.cost)/r.revenue)/10:null]:[null,null,null,null])]),
        footer:'Các phần thiếu giá vốn: '+rows.reduce((a,r)=>a+r.sold-r.tracked,0)+'   •   Phần bán mẫu: '+rows.reduce((a,r)=>a+r.demo,0)
    };
}
async function excel(r){
    const Excel=require('exceljs');
    const book=new Excel.Workbook();
    const s=book.addWorksheet('Viet Restaurant',{views:[{state:'frozen',ySplit:5}]});
    r.widths.forEach((w,k)=>{s.getColumn(k+1).width=Math.max(13,w/4);});
    for(const value of ['VIET RESTAURANT   /   '+r.title,r.period,r.note,r.footer]){
        const row=s.addRow([value]);
        s.mergeCells(row.number,1,row.number,r.headers.length);
        row.height=24;
        row.getCell(1).font={bold:row.number===1,size:row.number===1?14:11,color:{argb:'FF14352A'}};
    }
    const header=s.addRow(r.headers);
    header.height=22;
    header.eachCell(c=>{
        c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF14352A'}};
        c.font={bold:true,color:{argb:'FFFFFFFF'}};
    });
    s.autoFilter={from:{row:5,column:1},to:{row:5,column:r.headers.length}};
    for(const values of r.rows){
        const row=s.addRow(values);
        row.eachCell(c=>{if(typeof c.value==='number')c.numFmt=Number.isInteger(c.value)?'#,##0':'0.0';});
    }
    return book.xlsx.writeBuffer();
}
function pdf(r){
    const PDF=require('pdfkit');
    const doc=new PDF({size:'A4',margin:36,info:{Title:r.title}});
    const chunks=[];
    const done=new Promise((resolve,reject)=>{
        doc.on('data',b=>chunks.push(b));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
    });
    doc.registerFont('body',require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'));
    doc.registerFont('bold',require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'));
    let y=0;
    function draw(values,header=false){
        let x=40;
        doc.font(header?'bold':'body').fontSize(8);
        const text=values.map(v=>v==null?'—':typeof v==='number'?fmt(v):String(v));
        const height=Math.max(24,...text.map((v,i)=>doc.heightOfString(v,{width:r.widths[i]-8})+12));
        if(y+height>765){doc.addPage();heading();}
        doc.rect(40,y,510,height).fill(header?'#14352a':'#f5f7f5');
        doc.font(header?'bold':'body').fontSize(8).fillColor(header?'white':'#14352a');
        text.forEach((v,i)=>{doc.text(v,x+4,y+5,{width:r.widths[i]-8,align:i?'right':'left'});x+=r.widths[i];});
        y+=height+2;
    }
    function heading(){
        doc.fillColor('#b84312').font('bold').fontSize(10).text('VIET RESTAURANT',40,38);
        doc.fillColor('#14352a').fontSize(19).text(r.title,40,60);
        doc.font('body').fontSize(10).text(r.period,40,92).text(r.note,40,111).text(r.footer,40,130);
        y=158;
        draw(r.headers,true);
    }
    heading();
    for(const row of r.rows)draw(row);
    doc.end();
    return done;
}
async function send(res,format,report,name){
    if(!['pdf','xlsx'].includes(format))return res.status(400).json({message:'Định dạng không hợp lệ.'});
    const bytes=await (format==='pdf'?pdf(report):excel(report));
    res.set('Cache-Control','no-store').attachment(name+'.'+format).send(Buffer.from(bytes));
}
module.exports={send,revenue,dishes};

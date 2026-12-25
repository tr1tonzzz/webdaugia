// Build with @oai/artifact-tool installed in the authoring runtime.
import fs from 'node:fs/promises';
import path from 'node:path';
const { Presentation, PresentationFile } = await import(process.env.ARTIFACT_TOOL_PATH || '@oai/artifact-tool');
const root = process.cwd();
const dir = path.join(root, '.local', 'presentation');
await fs.mkdir(dir, {recursive:true});
const p = Presentation.create({slideSize:{width:1280,height:720}});
const C={bg:'#F7F3F0',ink:'#302329',muted:'#67575C',red:'#A82039',light:'#EADADF',white:'#FFFFFF',dark:'#321C26',gold:'#E3AD72'};
const noLine={style:'solid',fill:'none',width:0};
function box(s,x,y,w,h,fill,geometry='rect'){
 return s.shapes.add({geometry,position:{left:x,top:y,width:w,height:h},fill,line:noLine});
}
function txt(s,t,x,y,w,h,size,color=C.ink,bold=false){
 const q=s.shapes.add({geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:noLine});
 q.text=t; q.text.style={typeface:'Arial',fontSize:size+'pt',color,bold,insets:0,verticalAlignment:'middle',autoFit:'none'};
 return q;
}
function slide(title,sub){
 const s=p.slides.add(); s.background.fill=C.bg;
 txt(s,title,64,45,1150,68,32,C.ink,true);
 txt(s,sub,66,117,1130,42,17,C.muted);
 box(s,64,662,1152,2,C.light);
 txt(s,'DAUGIA  /  LẬP TRÌNH MẠNG',66,672,700,25,11,C.muted,true);
 txt(s,String(p.slides.items.length).padStart(2,'0'),1160,672,50,25,11,C.muted,true);
 return s;
}
function notes(s,cues,source){s.speakerNotes.text='Gợi ý trình bày\n'+cues+'\n\nNguồn\n'+source;}
function section(s,x,y,w,title,body){
 box(s,x,y,4,110,C.red);
 txt(s,title,x+20,y,w-20,35,21,C.red,true);
 txt(s,body,x+20,y+40,w-28,66,17,C.ink);
}
{
 const s=p.slides.add();s.background.fill=C.dark;
 box(s,70,100,58,5,C.gold);
 txt(s,'ĐẤU GIÁ TRỰC TUYẾN',68,175,1140,95,43,C.white,true);
 txt(s,'Đồ án Lập trình mạng',70,285,1000,65,25,C.gold);
 txt(s,'Backend C/POSIX · TCP · HTTP · SSE · React',70,470,1100,50,19,C.white);
 txt(s,'Bảo vệ hệ thống',70,612,900,36,15,C.light);
 notes(s,'Giới thiệu mục tiêu của đồ án và chuyển sang luồng đấu giá thực tế.','README.md');
}
{
 const s=slide('Bài toán và phạm vi','Một phòng có một vật phẩm đang đấu giá tại mỗi thời điểm.');
 section(s,70,215,550,'Quản trị viên','Tạo phòng, đăng bán, điều khiển hàng đợi và theo dõi nhật ký.');
 section(s,660,215,550,'Người tham gia','Vào phòng, đặt giá hoặc mua ngay, theo dõi lịch sử và hạn mức.');
 box(s,70,390,1140,160,C.white);
 txt(s,'Quy tắc cốt lõi',92,405,320,38,20,C.red,true);
 txt(s,'Giá tăng tối thiểu 10.000đ. Hạn mức chỉ tính khi mua thành công.\nMỗi tài khoản tham gia tối đa một phòng.',92,450,1080,80,19);
 notes(s,'Nêu phạm vi học tập. Hệ thống chốt kết quả, chưa xử lý thanh toán thật.','README.md, Quy tắc nghiệp vụ');
}
{
 const s=slide('Kiến trúc hệ thống','Server C giữ trạng thái và kiểm tra mọi lệnh nghiệp vụ.');
 const nodes=[{x:68,w:230,t:'React',b:'Trình duyệt'},{x:375,w:240,t:'C reactor',b:'poll / socket'},{x:690,w:230,t:'Engine',b:'Quy tắc đấu giá'},{x:995,w:210,t:'SQLite',b:'Lưu bền vững'}];
 for(const n of nodes){box(s,n.x,245,n.w,135,C.white);txt(s,n.t,n.x+15,262,n.w-30,46,22,C.red,true);txt(s,n.b,n.x+15,309,n.w-30,44,16);}
 for(const x of [309,628,932])box(s,x,305,52,4,C.red);
 txt(s,'HTTP / SSE',74,400,245,42,17,C.muted);
 txt(s,'TCP framing cho CLI C',375,400,340,42,17,C.muted);
 txt(s,'Transaction khi chốt giá',730,400,475,42,17,C.muted);
 txt(s,'Nginx phục vụ frontend và proxy /api trong Docker.',70,520,1120,50,19,C.ink,true);
 notes(s,'Chỉ rõ hai đường vào server: HTTP/SSE từ trình duyệt, TCP đóng khung từ CLI C. Các thay đổi đi qua engine và SQLite.','docs/ARCHITECTURE.md; Dockerfile; frontend/nginx.conf');
}
{
 const s=slide('TCP cần đóng khung bản tin','TCP cung cấp luồng byte có thứ tự. Một lần recv có thể nhận thiếu hoặc gộp bản tin.');
 box(s,72,225,260,110,C.red);box(s,338,225,860,110,C.white);
 txt(s,'4 byte',90,237,220,40,22,C.white,true);
 txt(s,'Độ dài big-endian',90,279,230,38,16,C.white);
 txt(s,'JSON UTF-8',360,239,780,40,22,C.red,true);
 txt(s,'Tối đa 64 KiB cho mỗi frame',360,280,790,36,17);
 txt(s,'Buffer tích lũy',74,390,350,43,20,C.red,true);
 txt(s,'Đợi đủ 4 byte độ dài, kiểm giới hạn, đợi đủ payload.\nXử lý lần lượt các frame còn trong buffer và giữ offset khi gửi thiếu.',74,440,1120,90,19);
 notes(s,'Mở client C, gửi rooms rồi login. Test 04 kiểm tra dữ liệu chia nhỏ và gộp.','docs/PROTOCOL.md; tests/integration.py, test_04');
}
{
 const s=slide('Một lượt đấu giá diễn ra thế nào?','Server quyết định giá hợp lệ và thời điểm kết thúc.');
 const steps=[['01','Tham gia','Kiểm tra phòng và mật khẩu.'],['02','Đặt giá','Kiểm tra bước giá, hạn mức và thời hạn.'],['03','Cập nhật','SSE báo refresh để giao diện lấy trạng thái mới.'],['04','Chốt phiên','Mua ngay hoặc hết giờ. Hàng đợi tiếp tục khi bật.']];
 steps.forEach((a,i)=>{let x=70+i*290;txt(s,a[0],x,216,260,52,26,C.red,true);box(s,x,280,250,3,C.light);txt(s,a[1],x,298,260,44,20,C.ink,true);txt(s,a[2],x,355,245,100,16);});
 txt(s,'Trong 30 giây cuối, một giá hợp lệ đặt lại thời hạn về 30 giây.',72,535,1120,50,18,C.muted);
 notes(s,'Giải thích người dẫn đầu không được rời phòng. Hạn mức chỉ tăng phần đã sử dụng khi mua thành công.','README.md, Quy tắc nghiệp vụ; docs/PROTOCOL.md');
}
{
 const s=slide('Demo trên hai phiên đăng nhập','Chuẩn bị một cửa sổ admin và một cửa sổ riêng tư cho người mua.');
 const rows=[['1','Admin mở phòng và bắt đầu hàng đợi.'],['2','Người mua vào phòng, đặt giá tăng ít nhất 10.000đ.'],['3','Quan sát giá cập nhật ở cửa sổ admin qua SSE.'],['4','Mua ngay, xem kết quả và món tiếp theo.'],['5','Mở tài khoản để xem hạn mức đã sử dụng.']];
 rows.forEach(([n,t],i)=>{let y=205+i*80;txt(s,n,74,y,55,58,22,C.red,true);txt(s,t,140,y,1030,58,19);if(i<4)box(s,140,y+66,1030,1,C.light);});
 notes(s,'Chạy python3 scripts/demo.py trước buổi bảo vệ. Dùng tài khoản được in ở terminal. Chọn một phòng, bấm Bắt đầu trong phiên admin.','scripts/demo.py; docs/DEFENSE.md');
}
{
 const s=slide('Kiểm thử và độ trễ','14 nhóm integration đạt. Kết quả tải dưới đây đo trên localhost ngày 06/12/2026.');
 const rows=[['Người dùng','HTTP trung bình','HTTP tối đa'],['30','6,141 ms','16,039 ms'],['100','21,216 ms','49,840 ms'],['128','28,294 ms','55,237 ms']];
 rows.forEach((r,i)=>{let y=210+i*65; if(i===0)box(s,70,y,1125,58,C.dark); else box(s,70,y,1125,58,C.white);
 r.forEach((v,j)=>txt(s,v,88+j*370,y+4,350,50,17,i===0?C.white:C.ink,i===0));});
 txt(s,'128 người qua phép thử 256 socket. 129 người có 2 lỗi khi giữ 258 socket.',72,490,1120,50,18,C.red,true);
 txt(s,'Mỗi người giữ 1 SSE và gửi HTTP. Phép đo ngắn, không gồm đăng nhập.',72,549,1120,45,16,C.muted);
 notes(s,'Môi trường Apple M1, 8 GiB RAM. Mỗi người 12 lượt, mục tiêu 3 request/giây. Độ trễ SSE đo riêng. Không suy ra năng lực Internet hay đăng nhập từ bảng.','docs/load-test-results-20261206.json; docs/AUDIT-20261206.md');
}
{
 const s=slide('Triển khai và giới hạn','Docker Compose chạy frontend nginx và backend C với volume SQLite.');
 box(s,70,218,535,220,C.dark);
 txt(s,'docker compose up --build -d',90,248,500,45,17,C.white,true);
 txt(s,'Mở localhost:5174\nTCP localhost:9090',90,306,490,94,18,C.light);
 section(s,650,220,545,'Giới hạn hiện tại','SQLite và PBKDF2 chạy đồng bộ. Triển khai Internet cần HTTPS và bảo vệ TCP.');
 txt(s,'Hướng phát triển',70,500,300,40,20,C.red,true);
 txt(s,'Giới hạn tần suất đăng nhập, phân trang và đo tải dài hơn.',70,548,1100,45,18);
 notes(s,'Kết thúc bằng kết quả Docker health check và đề cập giới hạn bảo mật. Không đưa mật khẩu admin vào slide.','compose.yaml; docs/DEPLOY.md; README.md');
}
for(let i=0;i<p.slides.items.length;i++){
 try{const blob=await p.export({slide:p.slides.items[i],format:'png',scale:0.75});await fs.writeFile(path.join(dir,'slide-'+(i+1)+'.png'),new Uint8Array(await blob.arrayBuffer()));}catch(e){console.warn('Render:',i+1,e.message);}
}
const pptx=await PresentationFile.exportPptx(p);
await pptx.save(path.join(dir,'candidate.pptx'));

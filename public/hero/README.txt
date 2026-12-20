hero.mp4 — giriş səhifəsinin fon videosu (həkim və robotun əlləri yaxınlaşır → toxunur → işıq).
Mənbə: Medical_Assistant_Hero_Slow.gif (720x357) → ffmpeg ilə 24 fps-ə interpolyasiya, 1440x714, səssiz, H.264 (deband + yüngül kəskinləşdirmə; mənbə yalnız 720x357, ona görə daha kəskin video üçün yüksək keyfiyyətli orijinal lazımdır), HƏR kadr açar kadr (scroll ilə ani axtarış; video scroll sürətində irəli-geri gedir).
Giriş səhifəsi videonu səhifə sürüşdürüldükcə irəli və geri oynadır. Video yoxdursa yalnız ribbon görünür.
Yenidən yaratmaq üçün:
ffmpeg -i Medical_Assistant_Hero_Slow.gif -vf "minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:vsbmc=1,deband=1thr=0.03:2thr=0.03:3thr=0.03:range=16:blur=1,scale=1440:-2:flags=lanczos,unsharp=5:5:0.5:5:5:0.0,format=yuv420p" -an -c:v libx264 -crf 25 -preset slow -g 1 -bf 0 -tune fastdecode -movflags +faststart hero.mp4

hero-small.mp4 — telefon üçün yüngül nüsxə (eni 700px-ə qədər), kadr eynidir:
ffmpeg -i hero.mp4 -vf "scale=1080:-2:flags=lanczos,format=yuv420p" -an -c:v libx264 -crf 27 -preset medium -g 1 -bf 0 -tune fastdecode -movflags +faststart hero-small.mp4

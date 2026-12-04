hero.mp4 — giriş səhifəsinin fon videosu (həkim və robotun əlləri yaxınlaşır → toxunur → işıq).
Mənbə: Medical_Assistant_Hero_Slow.gif (720x357) → ffmpeg ilə 24 fps-ə interpolyasiya, 1280x634, səssiz, H.264, hər 6 kadrda açar kadr (scroll ilə rəvan sürüşmə üçün).
Giriş səhifəsi videonu səhifə sürüşdürüldükcə irəli və geri oynadır. Video yoxdursa yalnız ribbon görünür.
Yenidən yaratmaq üçün:
ffmpeg -i Medical_Assistant_Hero_Slow.gif -vf "minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:vsbmc=1,scale=1280:-2:flags=lanczos,format=yuv420p" -an -c:v libx264 -crf 25 -preset slow -g 6 -bf 0 -movflags +faststart hero.mp4

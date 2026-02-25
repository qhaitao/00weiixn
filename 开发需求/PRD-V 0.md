在antigravity（一款Google的ide编程工具）中实现微信公众号文章写作。

需要使用的工具：mcp、skills、subagents

根据用户提供的信息（关键词、文章链接、视频链接、md文件、txt文件），深度解析或者对话，处理规则：

如果是youtube视频，调用notebooklm-mcp提取视频文字内容，需要用到notebook_create、otebook_id、notebook_get

提取到的文字需要保存到文件夹，先规整内容后再深度解析，生成微信公众号文章

如果是关键词或者是一句话、一段话，你可以先搜索网络有深度、有见解的文章，综合来分析生成微信公众号文章

如果是文章链接，想办法提取到本地后再解析

如果是文件直接解析

解析后生成md格式的文件，文章要有料、有用、有启发、有洞见

生成文章需要配图，调用gemini网站的web api实现生图。首先要有封面图，21:9；其他图片根据需要生成，生成前先生成生图提示词，图片比例16:9，生成图片均保存到本地

自动将生成图片插入md格式的文章

md转html，通过微信公众号API进行发布

文件夹及文件命名规则：生成文件夹内及文件按照日期+中文主题命名

尽量在antigravity中使用系统自带的模型（用户选择，目前支持gemini、claud、gpt）

应用层与数据层隔离，变量单独在env中统一管理

参考内容：

宝玉skill：https://github.com/JimLiu/baoyu-skills

https://github.com/sickn33/antigravity-awesome-skills

https://antigravity.google/docs/skills

https://antigravity.google/docs/mcp

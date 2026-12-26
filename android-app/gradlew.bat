@echo off
REM Gradle Wrapper Launcher
SetLocal
set DIR=%~dp0
set WRAPPER=%DIR%gradle\wrapper\gradle-wrapper.jar
%JAVA_HOME%\bin\java.exe -classpath "%WRAPPER%" org.gradle.wrapper.GradleWrapperMain %*
EndLocal
